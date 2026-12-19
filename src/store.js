// Footfall's data: the pages you track and a daily total for each.
// Everything is kept as JSON files in the data folder:
//   config.json   your pages and settings
//   stats.json    one total per page per day: views, readers, devices, countries…
//   today.json    today's anonymous reader codes and the day's random value, so a
//                 restart doesn't count someone twice. Replaced at midnight.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class InputError extends Error {}

const ID = /^[a-z0-9]{8}$/;
const newId = () => { const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < 8; i++) s += abc[crypto.randomInt(abc.length)]; return s; };
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const KEEP_DAYS = 800;
const MAX_KEYS = 200;

function writeJson(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

/** The local date (YYYY-MM-DD) and hour for a moment, in a time zone. */
export function localTime(ms, timeZone = 'UTC') {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
}
/** The `n` dates ending with `last`, oldest first. */
export function daysBack(last, n) {
  const out = [];
  const d = new Date(`${last}T12:00:00Z`);
  for (let i = n - 1; i >= 0; i--) out.push(new Date(d.getTime() - i * 86400000).toISOString().slice(0, 10));
  return out;
}
export function validZone(tz) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

const emptyDay = () => ({ views: 0, visitors: 0, ends: 0, hours: Array(24).fill(0), devices: {}, browsers: {}, os: {}, countries: {}, sources: {}, paths: {} });
function bump(bucket, key, n = 1) {
  if (!key) return;
  if (!(key in bucket) && Object.keys(bucket).length >= MAX_KEYS) key = 'Other';
  bucket[key] = (bucket[key] ?? 0) + n;
}

function checkPage(input, old = {}) {
  const p = {
    name: text(input.name ?? old.name, 80),
    url: text(input.url ?? old.url, 500),
    kind: input.kind ?? old.kind ?? 'embed',
    hosts: (Array.isArray(input.hosts) ? input.hosts : typeof input.hosts === 'string' ? input.hosts.split(/[\s,]+/) : old.hosts ?? [])
      .map((h) => text(h, 200).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '')).filter(Boolean).slice(0, 20),
    showCount: Boolean(input.showCount ?? old.showCount ?? false),
  };
  const problems = [];
  if (!p.name) problems.push('Give the page a name, like "Pricing" or "Job board".');
  if (!['embed', 'script'].includes(p.kind)) problems.push('Choose how the page is published.');
  if (p.url && !/^https:\/\/\S+$/.test(p.url)) problems.push('The page link should start with https://.');
  for (const h of p.hosts) if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h)) problems.push(`"${h}" isn't a website address, like yourname.notion.site.`);
  if (problems.length) throw new InputError(problems.join(' '));
  return p;
}

export class Store {
  constructor(dir, { now = () => Date.now() } = {}) {
    this.dir = dir;
    this.now = now;
    fs.mkdirSync(dir, { recursive: true });
    this.configFile = path.join(dir, 'config.json');
    this.statsFile = path.join(dir, 'stats.json');
    this.todayFile = path.join(dir, 'today.json');
    this.config = { timezone: 'UTC', pages: [], ...readJson(this.configFile, {}) };
    this.stats = readJson(this.statsFile, {});
    const today = readJson(this.todayFile, null);
    this.today = today && today.day === this.localNow().day ? today : null;
    this.recent = new Map();
    this.dirty = false;
    this.timer = setInterval(() => this.flush(), 5000);
    this.timer.unref?.();
  }
  localNow() { return localTime(this.now(), this.config.timezone); }
  saveConfig() { writeJson(this.configFile, this.config); }
  flush() {
    if (!this.dirty) return;
    writeJson(this.statsFile, this.stats);
    if (this.today) writeJson(this.todayFile, this.today);
    this.dirty = false;
  }
  close() { clearInterval(this.timer); this.flush(); }

  // ----- pages -----
  page(id) { return this.config.pages.find((p) => p.id === id) ?? null; }
  pageByShare(token) { return token ? this.config.pages.find((p) => p.shareToken && p.shareToken === token) ?? null : null; }
  addPage(input) {
    if (this.config.pages.length >= 500) throw new InputError('Footfall keeps up to 500 pages.');
    const page = { id: newId(), ...checkPage(input), shareToken: null, createdAt: new Date(this.now()).toISOString() };
    this.config.pages.push(page);
    this.saveConfig();
    return page;
  }
  updatePage(id, input) {
    const page = this.page(id);
    if (!page) return null;
    Object.assign(page, checkPage(input, page));
    this.saveConfig();
    return page;
  }
  removePage(id) {
    const before = this.config.pages.length;
    this.config.pages = this.config.pages.filter((p) => p.id !== id);
    if (this.config.pages.length === before) return false;
    delete this.stats[id];
    if (this.today) { delete this.today.readers[id]; delete this.today.ends[id]; }
    this.saveConfig();
    this.dirty = true;
    this.flush();
    return true;
  }
  setShare(id, on) {
    const page = this.page(id);
    if (!page) return null;
    page.shareToken = on ? crypto.randomBytes(18).toString('base64url') : null;
    this.saveConfig();
    return page;
  }
  setTimezone(tz) {
    tz = text(tz, 60);
    if (!validZone(tz)) throw new InputError(`"${tz}" isn't a time zone Footfall knows, like Europe/London or America/New_York.`);
    this.config.timezone = tz;
    this.saveConfig();
  }

  // ----- counting -----
  /** Today's record of who has been counted, made fresh with a new random value each day. */
  todayRecord(day) {
    if (!this.today || this.today.day !== day) {
      this.today = { day, salt: crypto.randomBytes(24).toString('base64url'), readers: {}, ends: {} };
      this.recent.clear();
      try { fs.rmSync(this.todayFile, { force: true }); } catch { /* fine */ }
    }
    return this.today;
  }
  get salt() { return this.todayRecord(this.localNow().day).salt; }

  /**
   * Counts one view. `hit` has pageId, reader (the anonymous code), at ('top' or
   * 'end'), and what's known: device, browser, os, country, source, path.
   * Returns what was counted.
   */
  record(hit) {
    const page = this.page(hit.pageId);
    if (!page) return { counted: false, reason: 'unknown page' };
    const t = this.now();
    const { day, hour } = localTime(t, this.config.timezone);
    const today = this.todayRecord(day);
    const byPage = (this.stats[page.id] ??= {});
    const d = (byPage[day] ??= emptyDay());
    const readerKey = `${hit.reader}|${hit.path ?? ''}`;
    if (hit.at === 'end') {
      const ends = (today.ends[page.id] ??= {});
      if (ends[readerKey]) return { counted: false, reason: 'already counted' };
      ends[readerKey] = 1;
      d.ends += 1;
      this.dirty = true;
      return { counted: true, end: true };
    }
    // The same reader loading the same page twice within 10 seconds is one view.
    const recentKey = `${page.id}|${readerKey}`;
    const last = this.recent.get(recentKey);
    this.recent.set(recentKey, t);
    if (this.recent.size > 50000) for (const [k, v] of this.recent) if (v < t - 10000) this.recent.delete(k);
    if (last && t - last < 10000) return { counted: false, reason: 'reload' };
    d.views += 1;
    d.hours[hour] += 1;
    if (hit.path) bump(d.paths, hit.path);
    const readers = (today.readers[page.id] ??= {});
    if (!readers[hit.reader]) {
      readers[hit.reader] = 1;
      d.visitors += 1;
      bump(d.devices, hit.device);
      bump(d.browsers, hit.browser);
      bump(d.os, hit.os);
      bump(d.countries, hit.country);
      if (hit.path != null) bump(d.sources, hit.source ?? 'Direct or unknown');
    }
    for (const k of Object.keys(byPage).sort().slice(0, Math.max(0, Object.keys(byPage).length - KEEP_DAYS))) delete byPage[k];
    this.dirty = true;
    return { counted: true };
  }

  // ----- reading -----
  /** Totals, a daily series and breakdowns for one page over the last `days` days. */
  report(id, days = 30) {
    days = Math.min(400, Math.max(1, Math.round(Number(days) || 30)));
    const dates = daysBack(this.localNow().day, days);
    const byPage = this.stats[id] ?? {};
    const out = { from: dates[0], to: dates.at(-1), days, views: 0, visitors: 0, ends: 0, series: [], hours: Array(24).fill(0), devices: {}, browsers: {}, os: {}, countries: {}, sources: {}, paths: {} };
    for (const date of dates) {
      const d = byPage[date];
      out.series.push({ date, views: d?.views ?? 0, visitors: d?.visitors ?? 0, ends: d?.ends ?? 0 });
      if (!d) continue;
      out.views += d.views; out.visitors += d.visitors; out.ends += d.ends;
      d.hours.forEach((n, h) => { out.hours[h] += n; });
      for (const k of ['devices', 'browsers', 'os', 'countries', 'sources', 'paths']) for (const [name, n] of Object.entries(d[k])) out[k][name] = (out[k][name] ?? 0) + n;
    }
    // Readers who reached the end can't outnumber readers counted at the top.
    out.endShare = out.visitors ? Math.min(1, out.ends / out.visitors) : null;
    return out;
  }
  /** Views for one page over all time, for the public counter. */
  totalViews(id) {
    return Object.values(this.stats[id] ?? {}).reduce((a, d) => a + d.views, 0);
  }
  csv(id) {
    const rows = [['date', 'views', 'readers', 'reached_end']];
    for (const [date, d] of Object.entries(this.stats[id] ?? {}).sort()) rows.push([date, d.views, d.visitors, d.ends]);
    return `${rows.map((r) => r.join(',')).join('\n')}\n`;
  }
}

export { ID as PAGE_ID };
