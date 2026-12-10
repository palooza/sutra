{
const $ = id => document.getElementById(id);
const PUN = '，。、！？；：', XF = 0.04;
let LIST = [], M = null, PID = '', S = null, ctx = null, bufs = {}, nodes = [], tl = [], raf = 0, state = 'idle', tEnd = 0, lastKey = '', lastLine = -1;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => offlineStatus()).catch(() => {});

async function offlineStatus() {
  if (!('caches' in window)) return;
  let ok = 0;
  for (const p of LIST) {
    let all = true;
    for (const f of p.files) if (!(await caches.match(`data/${p.id}/${f}`))) all = false;
    if (all) ok++;
  }
  $('off').textContent = ok === LIST.length && LIST.length ? '✓ 全部練習已下載，可離線使用。' : '正在下載練習，以便離線使用…';
  if (ok < LIST.length) setTimeout(offlineStatus, 3000);
}
function installHint() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('install').textContent = standalone ? '' : ios
    ? '安裝到主畫面：在 Safari 點「分享」→「加入主畫面」。'
    : '安裝：在瀏覽器選單中選「安裝應用程式」或「加到主畫面」。';
  $('install').hidden = standalone;
}

// ---------- library ----------
async function home() {
  stopAll(); state = 'idle';
  $('player').hidden = true; $('home').hidden = false;
  if (!LIST.length) LIST = await (await fetch('practices.json')).json();
  $('lib').innerHTML = LIST.map(p => `<a class="pc" href="#${p.id}"><span class="ic">${esc(p.title[0])}</span>
    <span><span class="t">${esc(p.title)}</span><br><span class="s">${esc(p.subtitle)}</span></span><span class="go">›</span></a>`).join('');
  installHint(); offlineStatus();
  document.title = '蘭老師儀軌';
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- player ----------
function loadS() { try { return Object.assign({ startAt: 0, caps: true, counts: {} }, JSON.parse(localStorage.getItem('paw:' + PID) || '{}')) } catch (e) { return { startAt: 0, caps: true, counts: {} } } }
function save() { try { localStorage.setItem('paw:' + PID, JSON.stringify(S)) } catch (e) {} }

function beads(on, total) {
  const k = Math.max(1, Math.min(total, 108)), R = 86, lit = total <= 108 ? on : on / total * 108;
  let s = '';
  for (let i = 0; i < k; i++) {
    const a = -Math.PI / 2 + i * 2 * Math.PI / k, x = 100 + R * Math.cos(a), y = 100 + R * Math.sin(a), r = k > 60 ? 3.2 : k > 25 ? 4.6 : 6.5, f = i < Math.floor(lit);
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${f ? '#f6cf6b' : '#ffffff22'}" stroke="${f ? '#b9781a' : '#ffffff33'}"/>`;
  }
  $('beads').innerHTML = s + `<circle cx="100" cy="${100 - R - 11}" r="5" fill="#b4231b"/>`;
}
function lines(text) {
  const out = []; let cur = '';
  for (const ch of text) {
    if (ch === '\n') { if (cur.trim()) out.push(cur); cur = ''; continue }
    cur += ch; if (PUN.includes(ch)) { out.push(cur); cur = '' }
  }
  if (cur.trim()) out.push(cur);
  const res = [];
  for (const l of out) { const w = l.trim().split(' '); if (w.length > 5) { for (let i = 0; i < w.length; i += 4) res.push(w.slice(i, i + 4).join(' ')) } else res.push(l) }
  return res;
}
function capHTML(text) {
  let i = 0;
  return lines(text).map((l, li) => `<span class="ln" data-l="${li}">` + [...l].map(ch => ch === ' ' ? '<i></i>' : PUN.includes(ch) ? `<b class="pu">${ch}</b>` : `<span data-i="${i++}">${esc(ch)}</span>`).join('') + '</span>').join('');
}
function paint(sec, T, tb, end, key) {
  const cap = $('cap');
  if (lastKey !== key) { cap.innerHTML = capHTML(sec.text); lastKey = key; lastLine = -1; cap.style.transform = 'translateY(0)' }
  const sp = cap.querySelectorAll('span[data-i]'); let curLine = 0;
  for (let i = 0; i < sp.length; i++) {
    const a = T[i], b = i + 1 < T.length ? T[i + 1] : Math.min(a + 0.5, end);
    const p = tb <= a ? 0 : tb >= b ? 1 : (tb - a) / (b - a);
    sp[i].className = p >= 1 ? 'done' : ''; sp[i].style.setProperty('--p', (p * 100).toFixed(0) + '%');
    if (tb >= a) curLine = +sp[i].parentNode.dataset.l;
  }
  if (curLine !== lastLine) {
    lastLine = curLine;
    for (const l of cap.querySelectorAll('.ln')) l.classList.toggle('on', +l.dataset.l === curLine);
    const el = cap.querySelector(`.ln[data-l="${curLine}"]`);
    if (el) cap.style.transform = `translateY(${-Math.max(0, el.offsetTop - 118 + el.offsetHeight / 2)}px)`;
  }
}
const countOf = s => S.counts[s.id] || s.count;
const fmt = d => `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}`;
function outline() {
  $('outline').innerHTML = M.sections.map((s, i) => `<li data-i="${i}" class="${i === S.startAt ? 'st' : ''}"><span class="no">${i + 1}</span>
    <span class="nm">${esc(s.label)}<small>${s.kind === 'chant' ? `錄音 ${s.count} 遍` : fmt(s.end - s.start)}</small></span>
    <span class="ctl">${s.kind === 'chant' ? `<span class="presets">${[7, 21, 108].map(n => `<button data-p="${n}" data-c="${s.id}">${n}</button>`).join('')}</span><input type="number" inputmode="numeric" min="1" max="1080" value="${countOf(s)}" data-c="${s.id}" aria-label="${esc(s.label)}次數"> 遍` : ''}
    <button data-s="${i}">${i === S.startAt ? '起點' : '從此開始'}</button></span></li>`).join('');
}
function buildRuns() {
  const items = [];
  M.sections.slice(S.startAt).forEach((s, k) => {
    const si = S.startAt + k;
    if (s.kind === 'prayer') { items.push({ si, f: s.file, from: s.start, to: s.end, T: s.timing }); return }
    const K = s.cuts.length, N = countOf(s);
    for (let n = 1; n <= N; n++) {
      const rec = K === 1 ? 0 : n === N ? K - 1 : (n - 1) % (K - 1);
      let from = s.cuts[rec];
      if (rec === 0 && n > 1) from = s.loopStart;
      if (rec === 0 && n === 1 && k === 0 && s.loopStart > s.cuts[0]) from = Math.max(s.cuts[0], s.loopStart - 0.3);
      items.push({ si, f: s.file, from, to: rec === K - 1 ? s.end : s.cuts[rec + 1], n, N, rec, T: s.timing[rec] });
    }
  });
  const runs = [];
  for (const it of items) {
    const r = runs[runs.length - 1];
    if (r && r.f === it.f && Math.abs(r.to - it.from) < 1e-3) { r.to = it.to; r.items.push(it) } else runs.push({ f: it.f, from: it.from, to: it.to, items: [it] });
  }
  return runs;
}
function schedule() {
  const runs = buildRuns(); let t = ctx.currentTime + 0.15; tl = []; nodes = [];
  runs.forEach((r, k) => {
    const d = r.to - r.from, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = bufs[r.f]; src.connect(g).connect(ctx.destination);
    const last = k === runs.length - 1, end = t + d;
    g.gain.setValueAtTime(k ? 0 : 1, t); if (k) g.gain.linearRampToValueAtTime(1, t + XF);
    g.gain.setValueAtTime(1, end - XF); g.gain.linearRampToValueAtTime(0, end);
    src.start(t, Math.max(0, r.from), d); nodes.push(src);
    for (const it of r.items) tl.push({ ...it, at: t + (it.from - r.from) });
    t = end - (last ? 0 : XF);
  });
  tEnd = t;
}
function frame() {
  const now = ctx.currentTime;
  if (now >= tEnd) { finish(); return }
  let cur = null; for (const e of tl) { if (e.at <= now) cur = e; else break }
  if (cur) {
    const s = M.sections[cur.si], tb = cur.from + (now - cur.at);
    $('sec').textContent = s.label;
    for (const li of $('outline').children) li.classList.toggle('cur', +li.dataset.i === cur.si);
    if (s.kind === 'chant') {
      $('rec').textContent = `錄音第 ${cur.rec + 1} 遍${cur.rec === s.cuts.length - 1 && s.cuts.length > 1 ? '（結尾）' : ''}`;
      $('cnt').textContent = cur.n; $('of').textContent = `/ ${cur.N} 遍`;
      beads(cur.n - 1 + Math.min(1, (tb - cur.from) / (cur.to - cur.from)), cur.N);
      paint(s, cur.T, tb, cur.to, s.id + ':' + cur.n);
    } else {
      $('rec').textContent = ''; $('cnt').textContent = cur.si + 1; $('of').textContent = `/ ${M.sections.length} 段`;
      beads(cur.si + (tb - s.start) / (s.end - s.start), M.sections.length);
      paint(s, cur.T, tb, s.end, s.id);
    }
    $('bar').style.width = Math.min(100, (tb - cur.from) / (cur.to - cur.from) * 100).toFixed(1) + '%';
  }
  raf = requestAnimationFrame(frame);
}
function stopAll() { for (const n of nodes) { try { n.stop() } catch (e) {} } nodes = []; cancelAnimationFrame(raf); if (ctx && ctx.state === 'running') ctx.suspend() }
function idleView() {
  const s = M.sections[S.startAt];
  $('sec').textContent = '起點：' + s.label; $('rec').textContent = ''; $('cnt').textContent = '—'; $('of').textContent = '準備'; $('bar').style.width = '0';
  lastKey = ''; $('cap').innerHTML = capHTML(s.text); $('cap').style.transform = 'translateY(0)'; beads(0, M.sections.length);
  for (const li of $('outline').children) li.classList.remove('cur');
}
function finish() { stopAll(); state = 'idle'; $('go').textContent = '開始'; $('stop').disabled = true; $('sec').textContent = '圓滿'; $('bar').style.width = '100%'; $('cnt').textContent = '圓滿'; $('of').textContent = ''; beads(1, 1) }
async function go() {
  if (state === 'idle') {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) {}
    await ctx.resume(); schedule(); state = 'play'; $('go').textContent = '暫停'; $('stop').disabled = false; frame();
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: M.title, artist: '蘭老師', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  } else if (state === 'play') { await ctx.suspend(); state = 'pause'; $('go').textContent = '繼續' }
  else { await ctx.resume(); state = 'play'; $('go').textContent = '暫停' }
}
function ui() {
  outline(); $('cap').classList.toggle('off', !S.caps);
  for (const b of $('capmode').children) b.setAttribute('aria-pressed', String((b.dataset.v === 'on') === S.caps));
  save();
}
async function fetchBuf(url) {
  const res = await fetch(url), total = +res.headers.get('content-length') || 0;
  if (!res.body) return res.arrayBuffer();
  const rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('go').textContent = total ? `載入中 ${Math.round(got / total * 100)}%` : `載入中 ${(got / 1e6).toFixed(1)} MB` }
  return new Blob(parts).arrayBuffer();
}
async function player(id) {
  stopAll(); state = 'idle';
  $('home').hidden = true; $('player').hidden = false; window.scrollTo(0, 0);
  $('go').disabled = true; $('go').textContent = '載入中…'; $('stop').disabled = true;
  PID = id; S = loadS();
  M = await (await fetch(`data/${id}/manifest.json`)).json();
  if (S.startAt >= M.sections.length) S.startAt = 0;
  $('ptitle').textContent = M.title; $('psub').textContent = M.subtitle || ''; document.title = M.title;
  ui(); idleView();
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  bufs = {};
  for (const [k, f] of Object.entries(M.files)) {
    const ab = await fetchBuf(`data/${id}/${f}`);
    if (PID !== id) return;
    bufs[k] = await new Promise((ok, no) => ctx.decodeAudioData(ab, ok, no));
  }
  $('go').disabled = false; $('go').textContent = '開始';
}
function route() {
  const id = location.hash.slice(1);
  (id ? player(id) : home()).catch(e => { $('go').textContent = '載入失敗'; $('sec').textContent = String(e) });
}
$('back').onclick = () => { location.hash = '' };
$('go').onclick = go;
$('stop').onclick = () => { stopAll(); state = 'idle'; $('go').textContent = '開始'; $('stop').disabled = true; idleView() };
$('outline').onclick = e => {
  const b = e.target.closest('button'); if (!b || state !== 'idle') return;
  if (b.dataset.s) { S.startAt = +b.dataset.s; ui(); idleView() }
  else if (b.dataset.p) { S.counts[b.dataset.c] = +b.dataset.p; ui() }
};
$('outline').onchange = e => { const id = e.target.dataset.c; if (id && state === 'idle') { S.counts[id] = Math.max(1, Math.min(1080, Math.round(+e.target.value || 1))); ui() } };
$('capmode').onclick = e => { const v = e.target.dataset.v; if (v) { S.caps = v === 'on'; ui() } };
addEventListener('hashchange', route);
route();
}
