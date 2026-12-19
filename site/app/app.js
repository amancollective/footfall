// The Footfall dashboard. It also runs:
//   - as a read-only page at /share/<link>, for one page's numbers;
//   - as a demo with made-up numbers (#demo, or on the project's website).
(() => {
  const $ = (id) => document.getElementById(id);
  const ROOT = new URL('../', location.href);
  const SHARE = /\/share\/([A-Za-z0-9_-]{20,40})$/.exec(location.pathname)?.[1] ?? null;
  const DEMO = !SHARE && (location.hash === '#demo' || location.hostname.endsWith('github.io'));
  let state = null;
  let current = null; // the page being looked at
  let editing = null;
  let view = 'home';

  function el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid);
    return e;
  }
  const svgEl = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  let toastTimer;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500); }
  const field = (form, name) => form.elements.namedItem(name);
  const num = (n) => Number(n).toLocaleString();
  const range = () => Number($('range').value);
  const dateLabel = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

  async function api(path, { method = 'GET', body } = {}) {
    if (DEMO) return demoApi(path, method, body);
    const res = await fetch(new URL(`api${path}`, ROOT), { method, headers: { Accept: 'application/json', ...(method !== 'GET' ? { 'Content-Type': 'application/json', 'X-Footfall': '1' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || `Something went wrong (${res.status}).`); e.status = res.status; e.data = data; throw e; }
    return data;
  }

  // ---------- sign in ----------
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('login-error').hidden = true;
    try { await api('/login', { method: 'POST', body: { password: $('login-password').value } }); $('login-password').value = ''; await load(); } catch (err) { $('login-error').textContent = err.message; $('login-error').hidden = false; }
  });
  $('logout').addEventListener('click', async () => { await api('/logout', { method: 'POST' }).catch(() => {}); location.reload(); });

  // ---------- views ----------
  function show(v) {
    view = v;
    for (const s of ['home', 'detail', 'settings']) $(s).hidden = s !== v;
    scrollTo?.(0, 0);
  }
  async function load() {
    if (SHARE) return loadShare();
    try { state = await api(`/state?days=${range()}`); } catch (e) {
      if (e.status === 401) {
        $('dash').hidden = true; $('login').hidden = false;
        if (e.data?.passwordSet === false) $('login-lead').textContent = 'This dashboard only opens on the computer running Footfall until FOOTFALL_PASSWORD is set.';
        return;
      }
      return toast(e.message);
    }
    $('login').hidden = true; $('dash').hidden = false;
    $('demo-note').hidden = !DEMO;
    $('logout').hidden = DEMO || !state.setup.passwordSet;
    renderHome();
    if (view === 'detail' && current) await openPage(current.id); else if (view === 'settings') openSettings(); else show('home');
  }
  $('range').addEventListener('change', () => load());
  for (const id of ['home-link', 'back', 'settings-back']) $(id).addEventListener('click', (e) => { e.preventDefault(); if (SHARE) return; current = null; show('home'); });

  // ---------- all pages ----------
  function spark(series) {
    const svg = svgEl('svg', { class: 'spark', viewBox: `0 0 ${series.length * 4} 40`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    const max = Math.max(1, ...series);
    series.forEach((v, i) => { const h = v ? Math.max(2, (v / max) * 38) : 0; if (h) svg.append(svgEl('rect', { x: i * 4 + 0.5, y: 40 - h, width: 3, height: h, rx: 1 })); });
    return svg;
  }
  function renderHome() {
    const label = $('range').selectedOptions[0].textContent.toLowerCase();
    $('home-lead').textContent = `Views and readers over the ${label}.`;
    $('empty').hidden = state.pages.length > 0;
    $('pages').replaceChildren(...state.pages.map((p) => el('button', { class: 'page-card', type: 'button', onclick: () => openPage(p.id) },
      el('span', { class: 'badge', text: p.kind === 'script' ? 'Whole site' : 'Notion page' }),
      el('span', { class: 'name', text: p.name }),
      el('span', { class: 'nums' },
        el('span', {}, el('b', { text: num(p.views) }), 'views'),
        el('span', {}, el('b', { text: num(p.visitors) }), 'readers'),
        el('span', {}, el('b', { text: p.endShare == null || !p.ends ? '–' : `${Math.round(p.endShare * 100)}%` }), 'reached the end')),
      spark(p.series))));
  }
  function pageForm(p) {
    editing = p ?? null;
    const f = $('page-form');
    f.reset();
    $('pf-title').textContent = p ? `Edit ${p.name}` : 'Track a page';
    $('pf-error').hidden = true;
    field(f, 'name').value = p?.name ?? '';
    field(f, 'url').value = p?.url ?? '';
    field(f, 'hosts').value = (p?.hosts ?? []).join(', ');
    field(f, 'showCount').checked = Boolean(p?.showCount);
    for (const r of f.querySelectorAll('input[name=kind]')) r.checked = r.value === (p?.kind ?? 'embed');
    show('home');
    f.hidden = false;
    field(f, 'name').focus();
  }
  $('add-page').addEventListener('click', () => pageForm());
  $('pf-cancel').addEventListener('click', () => { $('page-form').hidden = true; if (editing) openPage(editing.id); });
  $('page-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const body = { name: field(f, 'name').value, url: field(f, 'url').value, kind: f.querySelector('input[name=kind]:checked')?.value ?? 'embed', hosts: field(f, 'hosts').value, showCount: field(f, 'showCount').checked };
    try {
      const out = editing ? await api(`/pages/${editing.id}`, { method: 'PUT', body }) : await api('/pages', { method: 'POST', body });
      f.hidden = true;
      current = out.page;
      view = 'detail';
      toast(editing ? 'Saved.' : 'Page added. Follow the steps to set it up.');
      await load();
    } catch (err) { $('pf-error').textContent = err.message; $('pf-error').hidden = false; }
  });

  // ---------- one page ----------
  function bars(target, bucket, { limit = 8, label = (k) => k } = {}) {
    const rows = Object.entries(bucket).sort((a, b) => b[1] - a[1]);
    const total = rows.reduce((a, [, v]) => a + v, 0);
    const top = rows.slice(0, limit);
    const rest = rows.slice(limit).reduce((a, [, v]) => a + v, 0);
    if (rest) top.push(['Everything else', rest]);
    target.replaceChildren(...top.map(([name, v]) => {
      const fill = el('div', { class: 'fill' });
      fill.style.width = `${Math.max(2, (v / Math.max(1, total)) * 100)}%`;
      return el('li', {}, el('div', { class: 'label' }, el('span', { text: label(name) }), el('span', { text: `${Math.round((v / Math.max(1, total)) * 100)}%` })), el('div', { class: 'track' }, fill));
    }));
    if (!top.length) target.append(el('li', { class: 'mute', text: 'Nothing yet.' }));
    return top.length > 0;
  }
  const countryName = (() => { try { const dn = new Intl.DisplayNames([navigator.language || 'en'], { type: 'region' }); return (c) => { if (!/^[A-Z]{2}$/.test(c)) return c; try { return dn.of(c) ?? c; } catch { return c; } }; } catch { return (c) => c; } })();
  function chart(series) {
    const svg = $('chart');
    const W = 800; const H = 220; const pad = { l: 34, r: 8, t: 10, b: 26 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const max = Math.max(1, ...series.map((d) => d.views));
    const step = Math.ceil(max / 4);
    const top = step * 4;
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
    for (let i = 0; i <= 4; i++) {
      svg.append(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: y(i * step), y2: y(i * step) }));
      const t = svgEl('text', { x: pad.l - 6, y: y(i * step) + 4, 'text-anchor': 'end' }); t.textContent = num(i * step); svg.append(t);
    }
    const bw = (W - pad.l - pad.r) / series.length;
    series.forEach((d, i) => {
      const x = pad.l + i * bw;
      const g = svgEl('g');
      const tip = svgEl('title'); tip.textContent = `${dateLabel(d.date)}: ${num(d.views)} views, ${num(d.visitors)} readers`; g.append(tip);
      g.append(svgEl('rect', { class: 'v', x: x + bw * 0.12, y: y(d.views), width: Math.max(1, bw * 0.76), height: Math.max(0, H - pad.b - y(d.views)), rx: Math.min(3, bw * 0.2) }));
      g.append(svgEl('rect', { class: 'r', x: x + bw * 0.32, y: y(d.visitors), width: Math.max(1, bw * 0.36), height: Math.max(0, H - pad.b - y(d.visitors)), rx: Math.min(2, bw * 0.1) }));
      svg.append(g);
    });
    for (const i of [0, Math.floor(series.length / 2), series.length - 1]) {
      const t = svgEl('text', { x: pad.l + (i + 0.5) * bw, y: H - 6, 'text-anchor': i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle' });
      t.textContent = dateLabel(series[i].date); svg.append(t);
    }
  }
  function renderReport(page, r, timezone) {
    $('d-name').textContent = page.name;
    $('d-url').hidden = !page.url;
    if (page.url) { $('d-url').href = page.url; $('d-url').textContent = page.url; }
    $('d-views').textContent = num(r.views);
    $('d-readers').textContent = num(r.visitors);
    $('d-end').textContent = r.ends && r.endShare != null ? `${Math.round(r.endShare * 100)}%` : '–';
    $('d-per').textContent = r.visitors ? (r.views / r.visitors).toFixed(1) : '–';
    chart(r.series);
    bars($('d-devices'), r.devices);
    bars($('d-browsers'), r.browsers);
    $('countries-note').hidden = bars($('d-countries'), r.countries, { label: countryName });
    const script = page.kind === 'script';
    bars($('d-sources'), r.sources);
    $('d-sources').hidden = !script;
    $('sources-note').hidden = script;
    $('paths-box').hidden = !script;
    if (script) bars($('d-paths'), r.paths, { limit: 10 });
    const hmax = Math.max(1, ...r.hours);
    $('hours').replaceChildren(...r.hours.map((n, h) => { const d = el('div', { title: `${h}:00 – ${num(n)} views` }); d.style.height = `${(n / hmax) * 100}%`; return d; }));
    $('tz-note').textContent = `Times in ${timezone}.`;
  }
  async function openPage(id) {
    let out;
    try { out = await api(`/pages/${id}/report?days=${range()}`); } catch (e) { return toast(e.message); }
    current = out.page;
    $('page-form').hidden = true;
    renderReport(out.page, out.report, state.timezone);
    const origin = DEMO ? 'https://footfall.yoursite.com' : location.origin;
    $('install-embed').hidden = current.kind === 'script';
    $('install-script').hidden = current.kind !== 'script';
    $('embed-top').textContent = `${origin}/e/${current.id}${current.showCount ? '?show=count' : ''}`;
    $('embed-end').textContent = `${origin}/e/${current.id}?at=end`;
    $('script-tag').textContent = `<script defer src="${origin}/f.js" data-page="${current.id}"></script>`;
    $('export').href = DEMO ? '#' : new URL(`api/pages/${current.id}/export.csv`, ROOT).href;
    renderShare();
    show('detail');
  }
  function renderShare() {
    const on = Boolean(current.shareToken);
    $('share-on').hidden = !on;
    $('share-make').hidden = on;
    if (on) $('share-link').textContent = `${DEMO ? 'https://footfall.yoursite.com' : location.origin}/share/${current.shareToken}`;
  }
  async function setShare(on) {
    if (!on && !confirm('Turn the link off? Anyone using it will stop seeing the numbers.')) return;
    try { current = (await api(`/pages/${current.id}/share`, { method: 'POST', body: { on } })).page; renderShare(); } catch (e) { toast(e.message); }
  }
  $('share-make').addEventListener('click', () => setShare(true));
  $('share-off').addEventListener('click', () => setShare(false));
  $('edit-page').addEventListener('click', () => pageForm(current));
  $('delete-page').addEventListener('click', async () => {
    if (!confirm(`Stop tracking ${current.name}? Its numbers will be deleted, and this can't be undone. Remove the embed from Notion too.`)) return;
    try { await api(`/pages/${current.id}`, { method: 'DELETE' }); current = null; view = 'home'; toast('Stopped tracking.'); await load(); } catch (e) { toast(e.message); }
  });
  $('export').addEventListener('click', (e) => { if (DEMO) { e.preventDefault(); toast('The demo has no file to download.'); } });
  for (const b of document.querySelectorAll('[data-copy]')) {
    b.addEventListener('click', async () => {
      const text = $(b.dataset.copy).textContent;
      try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch { getSelection().selectAllChildren($(b.dataset.copy)); toast('Press Ctrl+C or ⌘C to copy.'); }
    });
  }

  // ---------- settings ----------
  function openSettings() {
    $('tz').value = state.timezone;
    $('tz-error').hidden = true;
    try { $('tz-list').replaceChildren(...Intl.supportedValuesOf('timeZone').map((z) => el('option', { value: z }))); } catch { /* older browsers */ }
    show('settings');
  }
  $('settings-btn').addEventListener('click', openSettings);
  $('tz-mine').addEventListener('click', () => { $('tz').value = Intl.DateTimeFormat().resolvedOptions().timeZone; });
  $('tz-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/settings', { method: 'PUT', body: { timezone: $('tz').value } }); toast('Saved.'); view = 'home'; await load(); } catch (err) { $('tz-error').textContent = err.message; $('tz-error').hidden = false; }
  });

  // ---------- a shared page ----------
  async function loadShare() {
    let out;
    try { out = await api(`/share/${SHARE}?days=${range()}`); } catch (e) {
      $('dash').hidden = false;
      $('main-msg')?.remove();
      document.querySelector('.main').replaceChildren(el('div', { class: 'card empty', id: 'main-msg' }, el('h2', { text: 'This link doesn\'t work' }), el('p', { class: 'quiet', text: e.message })));
      return;
    }
    $('login').hidden = true; $('dash').hidden = false;
    for (const id of ['settings-btn', 'logout', 'd-actions', 'install', 'share-box', 'back']) $(id).hidden = true;
    current = { ...out.page };
    renderReport(out.page, out.report, out.timezone);
    show('detail');
    document.title = `${out.page.name} · Footfall`;
  }

  // ---------- the demo ----------
  let demo = null;
  function demoData() {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const today = new Date().toISOString().slice(0, 10);
    const days = (n) => { const out = []; for (let i = n - 1; i >= 0; i--) out.push(new Date(Date.parse(`${today}T12:00:00Z`) - i * 864e5).toISOString().slice(0, 10)); return out; };
    const all = days(365);
    const make = (base, grow, endRate) => all.map((date, i) => {
      const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
      const views = Math.round(base * (1 + grow * (i / 365)) * (dow === 0 || dow === 6 ? 0.55 : 1) * (0.7 + rnd() * 0.6) + (rnd() < 0.03 ? base * 4 : 0));
      const visitors = Math.round(views * (0.62 + rnd() * 0.12));
      return { date, views, visitors, ends: Math.round(visitors * endRate * (0.85 + rnd() * 0.3)) };
    });
    const pages = [
      { id: 'roadmap1', name: 'Product roadmap', kind: 'embed', url: 'https://maya.notion.site/Roadmap', hosts: ['maya.notion.site'], showCount: false, shareToken: null, daily: make(48, 1.2, 0.34) },
      { id: 'jobsbrd2', name: 'Job board', kind: 'embed', url: 'https://maya.notion.site/Jobs', hosts: ['maya.notion.site'], showCount: true, shareToken: null, daily: make(22, 0.6, 0.58) },
      { id: 'mayadsgn', name: 'maya.design', kind: 'script', url: 'https://maya.design', hosts: ['maya.design'], showCount: false, shareToken: null, daily: make(95, 0.9, 0.41) },
    ];
    return { timezone: 'Europe/London', pages };
  }
  function demoReport(p, n) {
    const series = p.daily.slice(-n);
    const sum = (k) => series.reduce((a, d) => a + d[k], 0);
    const visitors = sum('visitors');
    const split = (shares) => Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, Math.round(visitors * v)]));
    const r = {
      days: n, from: series[0].date, to: series.at(-1).date, series, views: sum('views'), visitors, ends: sum('ends'),
      hours: [2, 1, 1, 0, 0, 1, 3, 7, 12, 15, 14, 13, 11, 12, 14, 15, 13, 11, 9, 8, 7, 6, 4, 3].map((h) => Math.round((sum('views') * h) / 198)),
      devices: split({ Computer: 0.58, Phone: 0.37, Tablet: 0.05 }),
      browsers: split({ Chrome: 0.52, Safari: 0.33, Firefox: 0.07, Edge: 0.06, Other: 0.02 }),
      os: {},
      countries: split({ US: 0.34, GB: 0.17, IN: 0.11, DE: 0.08, CA: 0.07, AU: 0.05, NL: 0.04, FR: 0.04, Other: 0.1 }),
      sources: p.kind === 'script' ? split({ Google: 0.31, 'Direct or unknown': 0.27, LinkedIn: 0.16, 'X (Twitter)': 0.1, newsletter: 0.09, 'Hacker News': 0.04, Notion: 0.03 }) : {},
      paths: p.kind === 'script' ? Object.fromEntries(Object.entries({ '/': 0.38, '/work': 0.21, '/about': 0.13, '/writing/notion-portfolio': 0.11, '/contact': 0.08, '/writing': 0.09 }).map(([k, v]) => [k, Math.round(sum('views') * v)])) : {},
    };
    r.endShare = r.visitors ? Math.min(1, r.ends / r.visitors) : null;
    return r;
  }
  function demoApi(path, method, body) {
    demo ??= demoData();
    const n = Number(new URL(path, 'http://x').searchParams.get('days')) || 30;
    const route = path.split('?')[0];
    const strip = ({ daily, ...p }) => p;
    let m;
    if (route === '/state') return { timezone: demo.timezone, setup: { passwordSet: true, countries: true }, pages: demo.pages.map((p) => { const r = demoReport(p, n); return { ...strip(p), views: r.views, visitors: r.visitors, ends: r.ends, endShare: r.endShare, series: r.series.map((d) => d.views) }; }) };
    if (route === '/pages' && method === 'POST') {
      if (!String(body.name ?? '').trim()) throw new Error('Give the page a name, like "Pricing" or "Job board".');
      const p = { id: Math.random().toString(36).slice(2, 10).padEnd(8, 'x'), ...body, hosts: String(body.hosts || '').split(/[\s,]+/).filter(Boolean), shareToken: null, daily: demo.pages[0].daily.map((d) => ({ date: d.date, views: 0, visitors: 0, ends: 0 })) };
      demo.pages.push(p);
      return { page: strip(p) };
    }
    if ((m = /^\/pages\/([^/]+)(\/\w+)?$/.exec(route))) {
      const p = demo.pages.find((x) => x.id === m[1]);
      if (!p) throw new Error('That page isn\'t in Footfall.');
      if (m[2] === '/report') return { page: strip(p), report: demoReport(p, n) };
      if (m[2] === '/share') { p.shareToken = body.on ? 'demo-share-link-not-real' : null; return { page: strip(p) }; }
      if (method === 'PUT') { Object.assign(p, { ...body, hosts: String(body.hosts || '').split(/[\s,]+/).filter(Boolean) }); return { page: strip(p) }; }
      if (method === 'DELETE') { demo.pages = demo.pages.filter((x) => x !== p); return { ok: true }; }
    }
    if (route === '/settings') { demo.timezone = body.timezone || demo.timezone; return { timezone: demo.timezone }; }
    throw new Error('The demo can\'t do that.');
  }

  load();
})();
