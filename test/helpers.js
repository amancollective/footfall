import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';

export const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'footfall-'));
export const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
export const WIN_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';

/** Starts Footfall on a free port, with a clock the test can move. */
export async function start(env = {}, { dataDir = tmpDir(), clock = { t: Date.parse('2026-12-18T10:00:00Z') } } = {}) {
  const server = createServer({ env, dataDir, log: () => {}, now: () => clock.t });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (p, { method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(base + p, { method, headers: { ...(method !== 'GET' ? { 'X-Footfall': '1' } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return res;
  };
  const json = async (p, opts) => (await call(p, opts)).json();
  /** Sends a view the way a browser would. */
  const view = (body, { ua = IPHONE, ip, headers = {} } = {}) => fetch(`${base}/hit`, { method: 'POST', headers: { 'User-Agent': ua, 'Content-Type': 'text/plain', ...(ip ? { 'X-Forwarded-For': ip } : {}), ...headers }, body: JSON.stringify(body) });
  const close = () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  return { server, base, call, json, view, clock, dataDir, close, signOut: () => { cookie = ''; } };
}
