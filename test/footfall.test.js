import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, IPHONE, MAC_CHROME, WIN_EDGE } from './helpers.js';
import { isBot, parseAgent, sourceOf, countryOf, readerCode, hostOf } from '../src/visitor.js';
import { staticFile, hostAllowed } from '../server.mjs';
import { localTime, daysBack } from '../src/store.js';

const PROXY = { FOOTFALL_TRUST_PROXY: '1' };
const NOTION = 'https://maya.notion.site/';

test('reads devices, browsers, bots, sources and countries', () => {
  assert.deepEqual(parseAgent(IPHONE), { browser: 'Safari', os: 'iOS', device: 'Phone' });
  assert.deepEqual(parseAgent(MAC_CHROME), { browser: 'Chrome', os: 'macOS', device: 'Computer' });
  assert.deepEqual(parseAgent(WIN_EDGE), { browser: 'Edge', os: 'Windows', device: 'Computer' });
  assert.equal(parseAgent('Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36').device, 'Tablet');
  assert.equal(parseAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36').device, 'Phone');
  for (const ua of ['', 'curl/8.4.0', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Iframely/1.3.1 (+https://iframely.com/docs/about)', 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 HeadlessChrome/131.0 Safari/537.36', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)']) assert.ok(isBot(ua), ua);
  assert.ok(!isBot(IPHONE));
  assert.equal(sourceOf({ ref: 'https://www.google.com/' }), 'Google');
  assert.equal(sourceOf({ ref: 'https://t.co/abc' }), 'X (Twitter)');
  assert.equal(sourceOf({ ref: 'https://www.linkedin.com/feed/' }), 'LinkedIn');
  assert.equal(sourceOf({ ref: 'https://blog.example.com/post', utm: 'newsletter' }), 'newsletter');
  assert.equal(sourceOf({ ref: 'https://someblog.dev/x' }), 'someblog.dev');
  assert.equal(sourceOf({ ref: 'https://www.mysite.com/other', ownHost: 'mysite.com' }), null);
  assert.equal(sourceOf({ ref: '' }), null);
  assert.equal(countryOf({ 'cf-ipcountry': 'de' }), 'DE');
  assert.equal(countryOf({ 'cf-ipcountry': 'XX' }), null);
  assert.equal(countryOf({}), null);
  assert.equal(hostOf('https://www.Maya.notion.site/x'), 'maya.notion.site');
  assert.equal(readerCode('a', '1.2.3.4', IPHONE, 'p1'), readerCode('a', '1.2.3.4', IPHONE, 'p1'));
  assert.notEqual(readerCode('a', '1.2.3.4', IPHONE, 'p1'), readerCode('b', '1.2.3.4', IPHONE, 'p1'), 'a new day gives a new code');
  assert.notEqual(readerCode('a', '1.2.3.4', IPHONE, 'p1'), readerCode('a', '1.2.3.4', IPHONE, 'p2'), 'codes differ between pages');
  assert.ok(hostAllowed('maya.notion.site', ['notion.site']));
  assert.ok(!hostAllowed('evilnotion.site', ['notion.site']));
  assert.ok(hostAllowed('anything.com', []));
  assert.ok(!hostAllowed('', ['maya.notion.site']));
  assert.deepEqual(localTime(Date.parse('2026-12-18T20:00:00Z'), 'Asia/Kolkata'), { day: '2026-12-19', hour: 1 });
  assert.deepEqual(daysBack('2026-03-02', 3), ['2026-02-28', '2026-03-01', '2026-03-02']);
});

test('counts views, readers and readers who reach the end of a Notion page', async () => {
  const s = await start(PROXY);
  try {
    const { page } = await s.json('/api/pages', { method: 'POST', body: { name: 'Pricing', url: 'https://maya.notion.site/Pricing-abc', kind: 'embed', hosts: 'maya.notion.site' } });
    assert.match(page.id, /^[a-z0-9]{8}$/);
    const v = (ip, ua, extra = {}) => s.view({ p: page.id, at: 'top', r: NOTION, w: 390, ...extra }, { ua, ip });
    let r = await v('1.1.1.1', IPHONE);
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    await v('1.1.1.1', IPHONE); // reload within 10 seconds: not another view
    await v('2.2.2.2', MAC_CHROME);
    await v('3.3.3.3', WIN_EDGE);
    s.clock.t += 60_000;
    await v('1.1.1.1', IPHONE); // a minute later: another view, same reader
    await v('1.1.1.1', IPHONE, { at: 'end' });
    await v('1.1.1.1', IPHONE, { at: 'end' }); // counted once
    await v('2.2.2.2', MAC_CHROME, { at: 'end' });
    // Not counted: bots, Notion's own editor, other sites, unknown pages and junk.
    await v('4.4.4.4', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
    await v('5.5.5.5', IPHONE, { r: 'https://www.notion.so/maya/Pricing-abc' });
    await v('6.6.6.6', IPHONE, { r: 'https://copycat.example.com/' });
    await v('8.8.8.8', IPHONE, { r: 'https://cdn.iframe.ly/', a: ['https://cdn.iframe.ly', 'https://www.notion.so'] }); // editing, through a wrapper frame
    await v('9.9.9.9', WIN_EDGE, { r: 'https://cdn.iframe.ly/', a: ['https://cdn.iframe.ly', 'https://maya.notion.site'] }); // a reader, through a wrapper frame
    await s.view({ p: 'zzzzzzzz', r: NOTION }, { ip: '7.7.7.7' });
    r = await fetch(`${s.base}/hit`, { method: 'POST', body: 'not json' });
    assert.equal(r.status, 204);
    s.server.store.flush();

    const { report } = await s.json(`/api/pages/${page.id}/report?days=7`);
    assert.equal(report.views, 5);
    assert.equal(report.visitors, 4);
    assert.equal(report.ends, 2);
    assert.equal(Math.round(report.endShare * 100), 50);
    assert.deepEqual(report.devices, { Phone: 1, Computer: 3 });
    assert.deepEqual(report.browsers, { Safari: 1, Chrome: 1, Edge: 2 });
    assert.deepEqual(report.sources, {}, 'an embed can\'t see where readers came from');
    assert.equal(report.series.length, 7);
    assert.equal(report.series.at(-1).date, '2026-12-18');
    assert.equal(report.hours[10], 5);

    const state = await s.json('/api/state?days=30');
    assert.equal(state.pages[0].views, 5);
    assert.equal(state.pages[0].series.length, 30);
    assert.equal(state.setup.countries, false);
  } finally { await s.close(); }
});

test('the script counts paths, sources and single-page navigation on a custom domain', async () => {
  const s = await start(PROXY);
  try {
    const { page } = await s.json('/api/pages', { method: 'POST', body: { name: 'mysite.com', kind: 'script', hosts: ['mysite.com'] } });
    const v = (ip, body, headers = {}) => s.view({ p: page.id, at: 'top', w: 1440, ...body }, { ua: MAC_CHROME, ip, headers: { Origin: 'https://mysite.com', 'CF-IPCountry': 'GB', ...headers } });
    await v('1.1.1.1', { u: 'https://mysite.com/', r: 'https://www.google.com/' });
    await v('1.1.1.1', { u: 'https://mysite.com/jobs', r: '' });
    await v('2.2.2.2', { u: 'https://mysite.com/jobs?utm_source=newsletter', r: '' }, { 'CF-IPCountry': 'US' });
    await v('3.3.3.3', { u: 'https://www.mysite.com/about', r: 'https://news.ycombinator.com/item?id=1' }, { Origin: 'https://www.mysite.com' });
    await v('4.4.4.4', { u: 'https://evil.com/', r: '' }, { Origin: 'https://evil.com' });
    await v('5.5.5.5', { u: 'https://mysite.com/', r: '', at: 'end' });
    const { report } = await s.json(`/api/pages/${page.id}/report?days=1`);
    assert.equal(report.views, 4);
    assert.equal(report.visitors, 3);
    assert.deepEqual(report.paths, { '/': 1, '/jobs': 2, '/about': 1 });
    assert.deepEqual(report.sources, { Google: 1, newsletter: 1, 'Hacker News': 1 });
    assert.deepEqual(report.countries, { GB: 2, US: 1 });
    assert.equal(report.ends, 1);
    assert.equal((await s.json('/api/state')).setup.countries, true);
  } finally { await s.close(); }
});

test('a new day brings a new anonymous code, and a restart keeps today\'s readers', async () => {
  const clock = { t: Date.parse('2026-12-18T10:00:00Z') };
  let s = await start(PROXY, { clock });
  const dataDir = s.dataDir;
  const { page } = await s.json('/api/pages', { method: 'POST', body: { name: 'Docs' } });
  const v = () => s.view({ p: page.id, r: NOTION }, { ip: '1.1.1.1' });
  await v();
  const saltBefore = s.server.store.today.salt;
  s.server.store.flush();
  await s.close();
  clock.t += 60_000;
  s = await start(PROXY, { clock, dataDir });
  try {
    assert.equal(s.server.store.today.salt, saltBefore, 'today\'s record survives a restart');
    await v();
    let { report } = await s.json(`/api/pages/${page.id}/report?days=2`);
    assert.equal(report.views, 2);
    assert.equal(report.visitors, 1, 'same reader, same day');
    clock.t += 86_400_000;
    await v();
    assert.notEqual(s.server.store.today.salt, saltBefore, 'a new random value each day');
    ({ report } = await s.json(`/api/pages/${page.id}/report?days=2`));
    assert.equal(report.visitors, 2);
    assert.deepEqual(report.series.map((d) => d.visitors), [1, 1]);
    // The data folder never holds an IP address or a browser string.
    s.server.store.flush();
    const fs = await import('node:fs');
    for (const f of fs.readdirSync(dataDir)) {
      const body = fs.readFileSync(`${dataDir}/${f}`, 'utf8');
      assert.ok(!body.includes('1.1.1.1') && !body.includes('iPhone'), f);
    }
  } finally { await s.close(); }
});

test('time zone decides which day and hour a view lands on', async () => {
  const s = await start(PROXY, { clock: { t: Date.parse('2026-12-18T20:30:00Z') } });
  try {
    assert.equal((await s.call('/api/settings', { method: 'PUT', body: { timezone: 'Mars/Olympus' } })).status, 400);
    await s.json('/api/settings', { method: 'PUT', body: { timezone: 'Asia/Kolkata' } });
    const { page } = await s.json('/api/pages', { method: 'POST', body: { name: 'Docs' } });
    await s.view({ p: page.id, r: NOTION }, { ip: '1.1.1.1' });
    const { report } = await s.json(`/api/pages/${page.id}/report?days=1`);
    assert.equal(report.to, '2026-12-19');
    assert.equal(report.hours[2], 1);
  } finally { await s.close(); }
});

test('password, share links, the public counter, export and delete', async () => {
  const s = await start({ ...PROXY, FOOTFALL_PASSWORD: 'correct horse' });
  try {
    assert.equal((await s.call('/api/state')).status, 401);
    assert.equal((await s.call('/api/login', { method: 'POST', body: { password: 'nope' } })).status, 401);
    assert.equal((await s.call('/api/login', { method: 'POST', body: { password: 'correct horse' }, headers: { 'X-Footfall': '' } })).status, 403);
    assert.equal((await s.call('/api/login', { method: 'POST', body: { password: 'correct horse' } })).status, 200);
    const bad = await s.call('/api/pages', { method: 'POST', body: { name: '', url: 'http://x', hosts: 'not a host' } });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /name.*https.*website address/s);
    const { page } = await s.json('/api/pages', { method: 'POST', body: { name: 'Job board', showCount: false } });
    await s.view({ p: page.id, r: NOTION }, { ip: '1.1.1.1' });
    assert.equal((await fetch(`${s.base}/count/${page.id}`)).status, 404, 'counter is off unless turned on');
    await s.json(`/api/pages/${page.id}`, { method: 'PUT', body: { showCount: true } });
    assert.deepEqual(await (await fetch(`${s.base}/count/${page.id}`)).json(), { views: 1 });

    const { page: shared } = await s.json(`/api/pages/${page.id}/share`, { method: 'POST', body: { on: true } });
    assert.ok(shared.shareToken.length >= 20);
    const pub = await (await fetch(`${s.base}/api/share/${shared.shareToken}?days=7`)).json();
    assert.equal(pub.page.name, 'Job board');
    assert.equal(pub.report.views, 1);
    assert.equal(pub.page.shareToken, undefined);
    assert.equal(pub.page.hosts, undefined);
    assert.equal((await fetch(`${s.base}/share/${shared.shareToken}`)).status, 200);
    await s.json(`/api/pages/${page.id}/share`, { method: 'POST', body: { on: false } });
    assert.equal((await fetch(`${s.base}/api/share/${shared.shareToken}`)).status, 404);

    const csv = await (await s.call(`/api/pages/${page.id}/export.csv`)).text();
    assert.equal(csv, 'date,views,readers,reached_end\n2026-12-18,1,1,0\n');

    s.signOut();
    assert.equal((await s.call(`/api/pages/${page.id}/report`)).status, 401);
    assert.equal((await s.call(`/api/pages/${page.id}/export.csv`)).status, 401);
    await s.call('/api/login', { method: 'POST', body: { password: 'correct horse' } });
    assert.equal((await s.call(`/api/pages/${page.id}`, { method: 'DELETE', headers: { 'X-Footfall': '' } })).status, 403);
    assert.equal((await s.call(`/api/pages/${page.id}`, { method: 'DELETE' })).status, 200);
    assert.equal((await s.json('/api/state')).pages.length, 0);
    assert.equal(s.server.store.stats[page.id], undefined);
  } finally { await s.close(); }
});

test('without a password the dashboard opens only on this computer', async () => {
  const s = await start({ FOOTFALL_TRUST_PROXY: '1' });
  try {
    assert.equal((await s.call('/api/state')).status, 200);
    assert.equal((await s.call('/api/state', { headers: { 'X-Forwarded-For': '8.8.8.8' } })).status, 401);
  } finally { await s.close(); }
  const s2 = await start({});
  try {
    assert.equal((await s2.call('/api/state', { headers: { 'X-Forwarded-For': '127.0.0.1' } })).status, 401, 'a forwarded request isn\'t trusted as local');
  } finally { await s2.close(); }
});

test('the embed can open inside Notion; nothing else can be framed', async () => {
  const s = await start(PROXY);
  try {
    const { page } = await s.json('/api/pages', { method: 'POST', body: { name: 'Docs' } });
    const e = await fetch(`${s.base}/e/${page.id}?at=end`);
    assert.equal(e.status, 200);
    assert.match(e.headers.get('content-security-policy'), /frame-ancestors \*/);
    assert.equal(e.headers.get('x-frame-options'), null);
    assert.match(await e.text(), /embed\.js/);
    const app = await fetch(`${s.base}/app/`);
    assert.match(app.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    const f = await fetch(`${s.base}/f.js`);
    assert.equal(f.status, 200);
    assert.match(f.headers.get('content-type'), /javascript/);
    assert.equal((await fetch(`${s.base}/e/embed.js`)).status, 200);
    assert.equal(staticFile('/app/../server.mjs'), null);
    assert.equal(staticFile('/data/config.json'), null);
    assert.equal(staticFile('/%2e%2e/server.mjs'), null);
    assert.equal((await fetch(`${s.base}/hit`, { method: 'OPTIONS' })).status, 204);
  } finally { await s.close(); }
});
