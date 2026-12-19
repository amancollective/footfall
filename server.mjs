// Runs Footfall.
//   /app/            your dashboard
//   /e/<page>        the tiny page that a Notion embed block shows; it counts the view
//   /f.js            the script for Notion sites on their own domain (Super, Fruition and the like)
//   /hit             where views are sent
//   /share/<link>    a read-only page of one page's numbers, if you turn sharing on
// Settings:
//   PORT, HOST              where to listen (default 127.0.0.1:8080; set HOST=0.0.0.0 on a server)
//   FOOTFALL_PASSWORD       your dashboard password (needed when not on your own computer)
//   FOOTFALL_DATA_DIR       where everything is kept (default ./data)
//   FOOTFALL_TRUST_PROXY    set to 1 behind a proxy such as Render's or Cloudflare's
//   FOOTFALL_SECRET         signs sign-in cookies (made and kept in the data folder if not set)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Store, InputError, PAGE_ID } from './src/store.js';
import { isBot, parseAgent, sourceOf, hostOf, countryOf, readerCode } from './src/visitor.js';
import { sameText, loadSecret, sessions, readCookie, sessionCookie, limiter, COOKIE } from './src/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(here, 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
// The embed has to open inside Notion, so it's the one page that may be framed.
const EMBED_CSP = "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors *";
const LOOPBACK = (ip) => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
// Opening a page in Notion's own app (to edit it) shouldn't count as a reader.
const NOTION_APP = new Set(['notion.so', 'app.notion.com', 'notion.com']);

export function staticFile(urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath); } catch { return null; }
  if (rel.endsWith('/')) rel += 'index.html';
  const parts = rel.split('/').filter(Boolean);
  if (!parts.length || !['app', 'e', 'shared', 'fonts', 'logo.svg', 'favicon.svg', 'f.js'].includes(parts[0])) return null;
  if (parts.some((p) => p === '..' || p.startsWith('.'))) return null;
  const file = path.join(SITE, ...parts);
  return file.startsWith(SITE + path.sep) ? file : null;
}

/** Whether a host is one of the page's sites, or a subdomain of one. */
export function hostAllowed(host, hosts) {
  if (!hosts.length) return true;
  return Boolean(host) && hosts.some((h) => host === h || host.endsWith(`.${h}`));
}

export function createServer({ env = process.env, dataDir, log = console.log, now = () => Date.now() } = {}) {
  const dir = dataDir ?? env.FOOTFALL_DATA_DIR ?? path.join(here, 'data');
  const store = new Store(dir, { now });
  const password = env.FOOTFALL_PASSWORD || '';
  const trustProxy = env.FOOTFALL_TRUST_PROXY === '1';
  const auth = sessions(loadSecret(env, dir), { now });
  const version = crypto.createHash('sha256').update(password).digest('hex').slice(0, 12);
  const loginLimit = limiter({ max: 10, windowMs: 15 * 60e3, now });
  const hitLimit = limiter({ max: 120, windowMs: 60e3, now });
  const shareLimit = limiter({ max: 60, windowMs: 60e3, now });
  let countriesSeen = false;

  const send = (res, status, data, extra = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(JSON.stringify(data));
  };
  const remoteOf = (req) => {
    const fwd = req.headers['x-forwarded-for'];
    return trustProxy ? String(fwd || '').split(',').pop().trim() || req.socket.remoteAddress : req.socket.remoteAddress;
  };
  const isAdmin = (req) => {
    const s = auth.read(readCookie(req.headers.cookie, COOKIE));
    if (s?.who === 'admin' && password && s.version === version) return true;
    return !password && LOOPBACK(remoteOf(req)) && !(req.headers['x-forwarded-for'] && !trustProxy);
  };
  async function readBody(req, max) {
    const chunks = [];
    let size = 0;
    for await (const c of req) { size += c.length; if (size > max) throw new InputError('That request is too big.'); chunks.push(c); }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new InputError("The request isn't valid JSON."); }
  }
  const serveFile = (req, res, file, headers = {}) => {
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found.'); }
    const h = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers };
    if (file.endsWith('.html') && !h['Content-Security-Policy']) h['Content-Security-Policy'] = CSP;
    res.writeHead(200, h);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  };

  /**
   * Counts one view. Browsers send it with sendBeacon, so the body is JSON sent as
   * plain text: p (page), at ('top' or 'end'), r (referrer), u (the page address,
   * from the script only) and w (screen width). Always answers 204, so nobody can
   * use it to find out which pages exist.
   */
  async function hit(req, res) {
    const done = () => { res.writeHead(204, { ...CORS, 'Cache-Control': 'no-store' }); res.end(); };
    const b = await readBody(req, 4096).catch(() => null);
    if (!b || typeof b !== 'object') return done();
    const page = PAGE_ID.test(String(b.p)) ? store.page(String(b.p)) : null;
    const ip = remoteOf(req) || '';
    const ua = String(req.headers['user-agent'] ?? '').slice(0, 400);
    if (!page || isBot(ua) || !hitLimit.take(`${ip}|${page.id}`)) return done();
    const fromScript = page.kind === 'script';
    const pageUrl = fromScript ? String(b.u ?? '').slice(0, 1000) : '';
    // Where the page was being read: the site the script runs on, or for an embed the page around it.
    const host = fromScript ? hostOf(req.headers.origin) || hostOf(pageUrl) : hostOf(b.r);
    // An embed may sit inside a wrapper frame, so check every page around it the browser named.
    const around = fromScript ? [host] : [host, ...(Array.isArray(b.a) ? b.a.slice(0, 5).map(hostOf) : [])].filter(Boolean);
    if (!fromScript && around.some((h) => NOTION_APP.has(h))) return done();
    if (page.hosts.length && !around.some((h) => hostAllowed(h, page.hosts))) return done();
    let utm = null;
    let pathName = null;
    if (fromScript) {
      try { const u = new URL(pageUrl); utm = u.searchParams.get('utm_source') || u.searchParams.get('ref'); pathName = decodeURI(u.pathname).slice(0, 200) || '/'; } catch { pathName = '/'; }
    }
    const width = Math.max(0, Math.min(10000, Math.round(Number(b.w) || 0)));
    const country = trustProxy ? countryOf(req.headers) : null;
    if (country) countriesSeen = true;
    store.record({
      pageId: page.id,
      reader: readerCode(store.salt, ip, ua, page.id),
      at: b.at === 'end' ? 'end' : 'top',
      ...parseAgent(ua, width),
      country,
      source: fromScript ? sourceOf({ ref: b.r, utm, ownHost: host }) : null,
      path: pathName,
    });
    return done();
  }

  async function api(req, res, url) {
    const method = req.method;
    const route = url.pathname.replace(/\/+$/, '');
    let m;
    if ((m = /^\/api\/share\/([A-Za-z0-9_-]{20,40})$/.exec(route)) && method === 'GET') {
      if (!shareLimit.take(remoteOf(req))) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
      const page = store.pageByShare(m[1]);
      if (!page) return send(res, 404, { error: 'This link has been turned off, or never existed.' });
      return send(res, 200, { page: { name: page.name, kind: page.kind, url: page.url }, report: store.report(page.id, url.searchParams.get('days')), timezone: store.config.timezone });
    }
    if (route === '/api/login' && method === 'POST') {
      if (req.headers['x-footfall'] !== '1') return send(res, 403, { error: 'Sign in from the dashboard.' });
      if (!loginLimit.take(remoteOf(req))) return send(res, 429, { error: 'Too many tries. Wait 15 minutes and try again.' });
      const b = await readBody(req, 10000);
      if (!password || !sameText(String(b.password ?? ''), password)) return send(res, 401, { error: password ? 'That password isn\'t right.' : 'Set FOOTFALL_PASSWORD to sign in from another computer.' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(auth.make('admin', version), { secure: trustProxy || req.socket.encrypted }) });
    }
    if (route === '/api/logout' && method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', {}) });
    if (!isAdmin(req)) return send(res, 401, { error: 'Please sign in.', passwordSet: Boolean(password) });
    if (method !== 'GET' && req.headers['x-footfall'] !== '1') return send(res, 403, { error: 'Changes must come from the dashboard.' });

    if (route === '/api/state' && method === 'GET') {
      const days = url.searchParams.get('days') || 30;
      return send(res, 200, {
        timezone: store.config.timezone,
        today: store.localNow().day,
        pages: store.config.pages.map((p) => {
          const r = store.report(p.id, days);
          return { ...p, views: r.views, visitors: r.visitors, ends: r.ends, endShare: r.endShare, series: r.series.map((s) => s.views) };
        }),
        setup: { passwordSet: Boolean(password), trustProxy, countries: countriesSeen },
      });
    }
    if (route === '/api/settings' && method === 'PUT') {
      const b = await readBody(req, 10000);
      if (b.timezone !== undefined) store.setTimezone(b.timezone);
      return send(res, 200, { timezone: store.config.timezone });
    }
    if (route === '/api/pages' && method === 'POST') return send(res, 201, { page: store.addPage(await readBody(req, 10000)) });
    if ((m = /^\/api\/pages\/([a-z0-9]{8})(\/[a-z.]+)?$/.exec(route))) {
      const [, id, sub] = m;
      if (!store.page(id)) return send(res, 404, { error: 'That page isn\'t in Footfall.' });
      if (!sub && method === 'PUT') return send(res, 200, { page: store.updatePage(id, await readBody(req, 10000)) });
      if (!sub && method === 'DELETE') { store.removePage(id); return send(res, 200, { ok: true }); }
      if (sub === '/report' && method === 'GET') return send(res, 200, { page: store.page(id), report: store.report(id, url.searchParams.get('days')) });
      if (sub === '/share' && method === 'POST') { const b = await readBody(req, 1000); return send(res, 200, { page: store.setShare(id, Boolean(b.on)) }); }
      if (sub === '/export.csv' && method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="footfall-${id}.csv"`, 'Cache-Control': 'no-store' });
        return res.end(store.csv(id));
      }
    }
    return send(res, 404, { error: 'Not found.' });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      if (url.pathname === '/hit') {
        if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
        if (req.method === 'POST') return await hit(req, res);
      }
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
      if (url.pathname === '/' || url.pathname === '/app') { res.writeHead(302, { Location: '/app/' }); return res.end(); }
      let m;
      if ((m = /^\/count\/([a-z0-9]{8})$/.exec(url.pathname))) {
        const page = store.page(m[1]);
        if (!page?.showCount) return send(res, 404, { error: 'Not found.' }, CORS);
        return send(res, 200, { views: store.totalViews(page.id) }, CORS);
      }
      if (/^\/e\/[a-z0-9]{8}$/.test(url.pathname)) return serveFile(req, res, path.join(SITE, 'e', 'index.html'), { 'Content-Security-Policy': EMBED_CSP, 'Referrer-Policy': 'origin' });
      if (/^\/share\/[A-Za-z0-9_-]{20,40}$/.test(url.pathname)) return serveFile(req, res, path.join(SITE, 'app', 'index.html'), { 'Referrer-Policy': 'no-referrer' });
      if (url.pathname === '/f.js') return serveFile(req, res, path.join(SITE, 'f.js'), { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' });
      const file = staticFile(url.pathname);
      const embedAsset = url.pathname.startsWith('/e/') || url.pathname.startsWith('/fonts/');
      return serveFile(req, res, file, embedAsset ? { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' } : {});
    } catch (e) {
      const status = e instanceof InputError ? 400 : 500;
      if (status === 500) log(e);
      if (res.headersSent) return res.end();
      send(res, status, { error: status === 500 ? 'Something went wrong.' : e.message });
    }
  });
  server.on('close', () => store.close());
  Object.assign(server, { store, password });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  let server;
  try { server = createServer(); } catch (e) { console.error(e.message); process.exit(1); }
  server.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log(`Footfall is running at http://localhost:${port}/app/`);
    if (!server.password) console.log('  No FOOTFALL_PASSWORD set, so the dashboard only works from this computer.');
  });
  const stop = () => { server.store.close(); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
