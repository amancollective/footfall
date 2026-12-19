// Footfall for Notion sites on their own domain (Super, Fruition, Feather and the like).
// Add it to your site's custom code:
//   <script defer src="https://YOUR-FOOTFALL/f.js" data-page="PAGE-ID"></script>
// It sends one view per page opened, and notes when a reader scrolls to the end.
// No cookies, nothing stored in the browser.
(() => {
  const s = document.currentScript;
  const id = s && s.dataset.page;
  if (!id || navigator.webdriver || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  const endpoint = `${new URL(s.src).origin}/hit`;
  let ref = document.referrer;
  const send = (at) => {
    const body = JSON.stringify({ p: id, at, r: ref, u: location.href, w: screen.width });
    let sent = false;
    try { sent = navigator.sendBeacon(endpoint, new Blob([body], { type: 'text/plain' })); } catch { /* use fetch */ }
    if (!sent) fetch(endpoint, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {});
  };
  let path = null;
  let ended = false;
  const view = () => {
    if (location.pathname === path) return;
    if (path !== null) ref = ''; // after the first page, the reader came from this site
    path = location.pathname;
    ended = false;
    send('top');
  };
  const scrolled = () => {
    if (ended) return;
    const doc = document.documentElement;
    if (doc.scrollHeight > innerHeight * 1.2 && scrollY + innerHeight >= doc.scrollHeight - 300) { ended = true; send('end'); }
  };
  // Sites built as single-page apps change pages without reloading.
  const push = history.pushState;
  history.pushState = function pushState(...args) { const out = push.apply(this, args); setTimeout(view, 50); return out; };
  addEventListener('popstate', () => setTimeout(view, 50));
  addEventListener('scroll', scrolled, { passive: true });
  view();
})();
