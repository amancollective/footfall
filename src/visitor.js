// What Footfall reads from one visit: the kind of device and browser, whether it's
// a bot, where the reader came from, and the daily anonymous reader code.
// Nothing here identifies a person: the reader code is a one-way hash made with a
// random value that changes every day and is never kept past that day.
import crypto from 'node:crypto';

const BOT = /bot\b|bot\/|crawl|spider|slurp|preview|iframely|embedly|headless|phantom|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|discord|skype|curl|wget|python|node-fetch|undici|axios|go-http|java\/|okhttp|httpclient|monitor|uptime|pingdom|scrapy|feedfetcher|notion/i;

/** True for link previews, crawlers, scripts and uptime checks. */
export function isBot(ua) {
  return !ua || ua.length < 20 || BOT.test(ua);
}

/** The browser, operating system and kind of device, from the browser's user agent. */
export function parseAgent(ua = '', width = 0) {
  const browser = /Edg(A|iOS)?\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
      : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
        : /Firefox\/|FxiOS/.test(ua) ? 'Firefox'
          : /Chrome\/|CriOS/.test(ua) ? 'Chrome'
            : /Safari\//.test(ua) ? 'Safari' : 'Other';
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
      : /CrOS/.test(ua) ? 'ChromeOS'
        : /Windows/.test(ua) ? 'Windows'
          : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
            : /Linux/.test(ua) ? 'Linux' : 'Other';
  const device = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'Tablet'
    : /Mobi|iPhone|iPod|Android/.test(ua) ? 'Phone'
      // iPads say they're Macs; a Mac-sized "Safari" with a tablet-sized screen is an iPad.
      : os === 'macOS' && width >= 744 && width <= 1032 && /Version\/[\d.]+ Safari/.test(ua) ? 'Tablet' : 'Computer';
  return { browser, os, device };
}

const SOURCES = [
  [/(^|\.)google\./, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'], [/(^|\.)search\.yahoo\./, 'Yahoo'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X (Twitter)'], [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'LinkedIn'], [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'Facebook'],
  [/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)reddit\.com$/, 'Reddit'], [/(^|\.)news\.ycombinator\.com$/, 'Hacker News'], [/(^|\.)youtube\.com$/, 'YouTube'],
  [/(^|\.)(notion\.so|notion\.site)$/, 'Notion'], [/(^|\.)chatgpt\.com$/, 'ChatGPT'], [/(^|\.)perplexity\.ai$/, 'Perplexity'], [/(^|\.)claude\.ai$/, 'Claude'],
];

/**
 * Where a reader came from, as a short name: utm_source when the link had one,
 * otherwise the site in the referrer. Visits from the page's own site don't count
 * as a source.
 */
export function sourceOf({ ref, utm, ownHost }) {
  if (utm) return String(utm).trim().slice(0, 60) || null;
  let host;
  try { host = new URL(ref).hostname.replace(/^www\./, ''); } catch { return null; }
  if (!host || (ownHost && host === ownHost.replace(/^www\./, ''))) return null;
  for (const [re, name] of SOURCES) if (re.test(host)) return name;
  return host.slice(0, 80);
}

/** The host of a URL, without www., or ''. */
export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

const COUNTRY_HEADERS = ['cf-ipcountry', 'x-vercel-ip-country', 'cloudfront-viewer-country', 'x-country-code', 'fly-client-country'];

/** The two-letter country, when a proxy in front of Footfall (Cloudflare, Vercel…) adds it. */
export function countryOf(headers) {
  for (const h of COUNTRY_HEADERS) {
    const v = String(headers[h] ?? '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(v) && v !== 'XX' && v !== 'T1') return v;
  }
  return null;
}

/** The anonymous reader code: the same for one reader on one page on one day, and nothing more. */
export function readerCode(salt, ip, ua, pageId) {
  return crypto.createHash('sha256').update(`${salt}|${ip}|${ua}|${pageId}`).digest('base64url').slice(0, 16);
}
