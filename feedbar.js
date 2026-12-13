/* myMowing — "Zenkit jobs last updated" bar + manager Refresh button.
   Self-contained. Injected by the worker before </body>. Reads only the worker's
   own /mowing.json (for the feed's generatedAt) and /api/refresh-* endpoints.
   Never touches the planner's internals, saved plans, or allocations. No token
   is ever present here — the worker holds it. Zenkit is never contacted here. */
(function () {
  if (window.__zkFeedBar) return; window.__zkFeedBar = 1;
  var timeEl, btn, note, bar;
  var lastGen = null, preRefreshGen = null, polling = false, pollUntil = 0;

  function addCss() {
    var s = document.createElement('style');
    s.textContent =
      '#zkbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:#eef3f0;border:1px solid #cfe9d9;border-radius:12px;padding:8px 12px;margin:10px 0;font-size:13px;color:#2e5b45}' +
      '#zkbar .zkt{font-weight:800}' +
      '#zkbar.zwarn{background:#fdf4e2;border-color:#ecd9a7;color:#8a6d1a}' +
      '#zkbar.zerr{background:#fde8e4;border-color:#f3c9bf;color:#8a2f1a}' +
      '#zkbar .zsp{flex:1}' +
      '#zkbtn{border:1px solid #2e8b57;background:#2e8b57;color:#fff;font:inherit;font-weight:800;font-size:12.5px;border-radius:9px;padding:6px 13px;cursor:pointer;white-space:nowrap}' +
      '#zkbtn:disabled{opacity:.55;cursor:default}' +
      '#zkbtn.load{background:#b4701d;border-color:#b4701d}' +
      '#zknote{font-size:12.5px;width:100%;margin-top:1px}';
    document.head.appendChild(s);
  }

  function mount() {
    bar = document.createElement('div'); bar.id = 'zkbar';
    bar.innerHTML =
      '<span>🔄 Zenkit jobs last updated: <span class="zkt" id="zktime">checking…</span></span>' +
      '<span class="zsp"></span>' +
      '<button id="zkbtn" hidden>Refresh</button>' +
      '<div id="zknote" hidden></div>';
    var a = document.getElementById('demobar') || document.getElementById('main');
    if (a && a.parentNode) a.parentNode.insertBefore(bar, a.nextSibling); else document.body.insertBefore(bar, document.body.firstChild);
    timeEl = document.getElementById('zktime'); btn = document.getElementById('zkbtn'); note = document.getElementById('zknote');
    btn.addEventListener('click', onBtn);
  }

  var MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  function parseGen(g) {
    if (!g || /demo/i.test(g)) return null;
    var m = g.match(/(\d{1,2})\s+([A-Za-z]{3}),?\s+(\d{1,2}):(\d{2})/);
    if (!m || !(m[2] in MON)) return null;
    var now = new Date(), d = new Date(now.getFullYear(), MON[m[2]], +m[1], +m[3], +m[4]);
    if (d - now > 2 * 864e5) d.setFullYear(now.getFullYear() - 1);  // year rollover guard
    return d;
  }
  function fmtClock(d) { var h = d.getHours(), m = d.getMinutes(), ap = h >= 12 ? 'pm' : 'am', hh = h % 12; if (hh === 0) hh = 12; return hh + ':' + String(m).padStart(2, '0') + ap; }
  function pretty(g) {
    var d = parseGen(g); if (!d) return g || '—';
    var now = new Date(), t = fmtClock(d), yest = new Date(now); yest.setDate(yest.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return 'Today ' + t;
    if (d.toDateString() === yest.toDateString()) return 'Yesterday ' + t;
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + t;
  }

  function render(gen) {
    lastGen = gen; timeEl.textContent = pretty(gen);
    var d = parseGen(gen), stale = false, now = new Date();
    if (d) { var weekday = now.getDay() >= 1 && now.getDay() <= 5; if (weekday && now.getHours() >= 8 && d.toDateString() !== now.toDateString()) stale = true; }
    bar.className = stale ? 'zwarn' : '';
    if (stale && note.hidden) { note.hidden = false; note.textContent = 'Not refreshed yet today — tap Refresh to pull the latest from Zenkit.'; }
  }

  async function fetchGen() {
    var r = await fetch('/mowing.json?cb=' + Date.now(), { credentials: 'include', cache: 'no-store' });
    if (!r.ok) throw new Error('feed ' + r.status);
    var j = await r.json(); if (j && j.ok === false) throw new Error(j.error || 'feed');
    return j.generatedAt || null;
  }

  async function init() {
    addCss(); mount();
    try { var st = await fetch('/api/refresh-state', { credentials: 'include' }).then(function (r) { return r.json(); });
      if (st && st.isManager) { btn.hidden = false; if (!st.allowedNow) cooldown(st.waitSec); } } catch (e) {}
    try { render(await fetchGen()); } catch (e) { bar.className = 'zerr'; timeEl.textContent = 'couldn’t check'; }
  }

  var cdTimer = null;
  function cooldown(sec) {
    if (cdTimer) clearInterval(cdTimer);
    btn.disabled = true;
    function tick() { if (sec <= 0) { btn.disabled = false; btn.textContent = 'Refresh'; clearInterval(cdTimer); return; } btn.textContent = 'Refresh (' + Math.ceil(sec / 60) + 'm)'; sec -= 1; }
    tick(); cdTimer = setInterval(tick, 1000);
  }

  async function onBtn() {
    if (btn.dataset.mode === 'load') { doLoad(); return; }
    btn.disabled = true; note.hidden = false; bar.className = ''; note.textContent = 'Refreshing… pulling the latest from Zenkit (usually under 2 minutes).';
    preRefreshGen = lastGen;
    try {
      var r = await fetch('/api/refresh-feed', { method: 'POST', credentials: 'include' });
      var j = await r.json().catch(function () { return {}; });
      if (r.status === 429) { note.textContent = 'Just refreshed — please wait about ' + Math.max(1, Math.ceil((j.waitSec || 0) / 60)) + ' min before refreshing again.'; cooldown(j.waitSec || 60); return; }
      if (r.status === 409) { note.textContent = 'A refresh is already running — the new jobs will appear shortly.'; startFeedPoll(); return; } // a run (scheduled or manual) is already in progress; just wait for the feed to advance
      if (!r.ok || !j.ok) { note.textContent = 'Couldn’t start a refresh' + (j && j.error ? ' (' + j.error + ')' : '') + '. Jobs are unchanged — try again shortly.'; bar.className = 'zerr'; btn.disabled = false; return; }
      startStatusPoll(j.dispatchedAt || new Date().toISOString()); // watch OUR specific run to completion
    } catch (e) { note.textContent = 'Couldn’t start a refresh — try again shortly.'; bar.className = 'zerr'; btn.disabled = false; }
  }

  function ready(g) { render(g); note.textContent = '✓ New Zenkit data is ready (updated ' + pretty(g) + ').'; btn.textContent = 'Load new jobs'; btn.classList.add('load'); btn.dataset.mode = 'load'; btn.disabled = false; }
  function stopped(msg, err) { note.textContent = msg; if (err) bar.className = 'zerr'; btn.disabled = false; } // keeps the existing jobs + existing time on screen

  // After OUR dispatch: confirm the specific workflow_dispatch run COMPLETED SUCCESSFULLY and the feed actually advanced.
  function startStatusPoll(since) { polling = true; pollUntil = Date.now() + 8 * 60e3; statusPoll(since); }
  async function statusPoll(since) {
    if (!polling) return;
    if (Date.now() > pollUntil) { polling = false; stopped('Refresh is taking longer than usual — the feed may still be building. Check again in a minute.'); return; }
    try {
      var r = await fetch('/api/refresh-status?since=' + encodeURIComponent(since), { credentials: 'include', cache: 'no-store' });
      var s = await r.json();
      var run = s && s.run;
      if (run && run.status === 'completed') {
        polling = false;
        if (run.conclusion === 'success') {
          if (s.generatedAt && s.generatedAt !== preRefreshGen) { ready(s.generatedAt); }
          else { stopped('Refresh ran, but Zenkit returned no new jobs (it may have been busy). Jobs are unchanged.'); } // completed OK, nothing new published — not claimed as new data
        } else {
          stopped('Refresh failed — it did not complete successfully. Jobs are unchanged.', true);
        }
        return;
      }
    } catch (e) {}
    setTimeout(function () { statusPoll(since); }, 15000);
  }

  // For the "already running" case: no specific run of ours to track — just wait for the feed to advance.
  function startFeedPoll() { polling = true; pollUntil = Date.now() + 8 * 60e3; feedPoll(); }
  async function feedPoll() {
    if (!polling) return;
    if (Date.now() > pollUntil) { polling = false; stopped('Still refreshing — check again in a minute.'); return; }
    try { var g = await fetchGen(); if (g && g !== preRefreshGen) { polling = false; ready(g); return; } } catch (e) {}
    setTimeout(feedPoll, 15000);
  }

  function doLoad() {
    if (!window.confirm('Load the new jobs now?\n\nIf you have changes you haven’t saved, save them first — loading will refresh the page.')) return;
    location.reload();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
