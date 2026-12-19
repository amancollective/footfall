// Runs inside the Notion embed block. Sends one view to Footfall, and shows the
// view count if the embed address asks for it (?show=count).
(() => {
  const id = location.pathname.split('/').filter(Boolean).pop();
  const q = new URLSearchParams(location.search);
  // Notion may wrap embeds in another frame, so send every page around this one that the browser names.
  const around = Array.from(location.ancestorOrigins || []).slice(0, 5);
  const body = JSON.stringify({ p: id, at: q.get('at') === 'end' ? 'end' : 'top', r: document.referrer, a: around, w: screen.width });
  let sent = false;
  try { sent = navigator.sendBeacon('/hit', new Blob([body], { type: 'text/plain' })); } catch { /* use fetch */ }
  if (!sent) fetch('/hit', { method: 'POST', body, keepalive: true }).catch(() => {});

  for (const c of ['dark', 'left', 'right']) if (q.get('theme') === c || q.get('align') === c) document.body.classList.add(c);
  if (q.get('show') !== 'count') return;
  setTimeout(() => {
    fetch(`/count/${id}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d) return;
      const el = document.getElementById('count');
      el.textContent = `${d.views.toLocaleString()} ${d.views === 1 ? 'view' : 'views'}`;
      el.hidden = false;
    }).catch(() => {});
  }, 400);
})();
