{
const $ = id => document.getElementById(id);
const PUN = '，。、！？；：', XF = 0.04, PMIN = 0.5, PMAX = 2, PSTEP = 0.05;
let LIST = [], RIT = [], M = null, PID = '', ctx = null, bufs = {}, nodes = [], tl = [], raf = 0, state = 'idle', tEnd = 0, lastKey = '', lastLine = -1;

// ---------- settings ----------
// One versioned record in localStorage. Everything is keyed by stable practice / section ids,
// chant counts are stored only when they differ from the recording, and anything that no longer
// matches the current practices is dropped when it is loaded.
const SKEY = 'paw:settings', SV = 2, TABS = ['fav', 'all', 'seq', 'cal', 'cnt'];
const G = loadG();
function loadG() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SKEY)) } catch (e) {}
  if (!s || typeof s !== 'object') s = { v: 1 };
  if ((s.v | 0) < 2) s = migrateV1(s);
  return normG(s);
}
function migrateV1(s) { // v1 kept one record per practice: paw:<id> = {startAt, caps, counts}
  const out = { ...s, v: 2, counts: {} };
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('paw:') || k === SKEY) continue;
    let o = null; try { o = JSON.parse(localStorage.getItem(k)) } catch (e) {}
    if (!o || typeof o !== 'object' || !('counts' in o || 'startAt' in o || 'caps' in o)) continue; // not a v1 record (paw:syncurl, paw:cloud, paw:gauth…): leave it
    if (o.counts) out.counts[k.slice(4)] = o.counts; if (o.caps === false) out.caps = false;
    try { localStorage.removeItem(k) } catch (e) {}
  }
  return out;
}
// fields this version doesn't know (written by a newer version) are kept as they are, so going back and forth between
// versions loses nothing; known fields are checked and fall back to their defaults; a change of meaning gets a new SV and a migration
function keepUnknown(s) { const known = ['v', 'script', 'caps', 'view', 'wview', 'awake', 'prate', 'rspeed', 'rmode', 'upd', 'sitImg', 'tview', 'cn', 'cgoal', 'cpat', 'tab', 'favs', 'counts', 'hd', 'seqs']; return Object.fromEntries(Object.entries(s).filter(([k, v]) => !known.includes(k) && /^[a-z]\w{0,30}$/i.test(k) && JSON.stringify(v).length < 20000)) }
function normG(s) {
  const counts = {};
  if (s.counts && typeof s.counts === 'object') for (const [p, c] of Object.entries(s.counts)) if (c && typeof c === 'object') counts[p] = { ...c };
  return { ...keepUnknown(s), v: SV, script: s.script === 's' ? 's' : 't', caps: true, view: s.view === 'img' ? 'img' : 'cap', wview: ['cap', 'img'].includes(s.wview) ? s.wview : 'both', awake: s.awake !== false, prate: +s.prate >= PMIN && +s.prate <= PMAX ? Math.round(+s.prate / PSTEP) * PSTEP : 1, rspeed: Math.max(60, Math.min(360, +s.rspeed || 150)), rmode: s.rmode === 'plain' ? 'plain' : 'guide', tview: s.tview === 'read' ? 'read' : 'cap', upd: typeof s.upd === 'boolean' ? s.upd : null, sitImg: typeof s.sitImg === 'string' ? s.sitImg : '',
    // 計數: current count, round size, pattern
    cn: Math.max(0, s.cn | 0), cgoal: s.cgoal === 21 ? 21 : 108, cpat: typeof s.cpat === 'string' ? s.cpat : '', tab: TABS.includes(s.tab) ? s.tab : '',
    favs: Array.isArray(s.favs) ? [...new Set(s.favs.filter(x => typeof x === 'string'))] : [], counts,
    hd: Array.isArray(s.hd) ? [...new Set(s.hd.filter(x => typeof x === 'string'))] : [], // practice or 'seq:<id>' ids that play the HD recordings
    seqs: Array.isArray(s.seqs) ? s.seqs.filter(q => q && typeof q.id === 'string' && /^u[0-9a-z]{4,40}$/.test(q.id)).map(q => ({ id: q.id, title: String(q.title || '我的儀軌'),
      items: Array.isArray(q.items) ? q.items.filter(it => it && typeof it.p === 'string').map(it => ({ k: /^[0-9a-z]{1,40}$/.test(it.k) ? it.k : newKey(), p: it.p })) : [] })) : [] };
}
function newKey() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }
function saveG() { try { localStorage.setItem(SKEY, JSON.stringify(window.syncSaveView ? syncSaveView(G) : G)) } catch (e) {} if (window.clDirty) clDirty() } // 共修: a follower saves its own counts and speed, not the leader's
// ask the browser not to evict our storage (Safari/Chrome may clear site data under pressure)
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {}) } catch (e) {}
function pruneToList() {
  // Never delete the person's data here: an id we don't know (a failed fetch, a practice that
  // is renamed or comes back later) is only hidden. Favourites and ritual items are filtered when shown.
}
function pruneToManifest() { // drop counts for sections that are gone, bad values, or values equal to the recording
  const c = G.counts[PID]; if (!c) return;
  for (const k of Object.keys(c)) {
    const s = M.sections.find(x => x.id === k && (x.kind === 'chant' || x.kind === 'sit')), n = Math.round(+c[k]);
    if (!s || !(s.kind === 'sit' ? n >= 0 && n <= SITMAX : n >= 1 && n <= 1080) || n === s.count) delete c[k]; else c[k] = n;
  }
  if (!Object.keys(c).length) delete G.counts[PID];
  saveG();
}
// free (盡力念誦): recited too fast to follow or count; the recording plays through once, no count to set
const countOf = s => s.free ? s.cuts.length : (c => s.id in c ? c[s.id] : s.count)(G.counts[PID] || {});
const SITMAX = 600;
function setCount(id, n) {
  const s = M.sections.find(x => x.id === id); if (!s) return;
  const sit = s.kind === 'sit'; // 打坐: minutes, 0 = 不定時 (open: tap to end)
  n = sit ? Math.max(0, Math.min(SITMAX, Math.round(+n || 0))) : Math.max(1, Math.min(1080, Math.round(+n || 1)));
  const c = G.counts[PID] || (G.counts[PID] = {});
  if (n === s.count) delete c[id]; else c[id] = n;
  if (!Object.keys(c).length) delete G.counts[PID];
  ui(); if (!sit) countsChanged();
}
const isFav = id => G.favs.includes(id);
function toggleFav(id) { G.favs = isFav(id) ? G.favs.filter(x => x !== id) : [...G.favs, id]; saveG() }

// ---------- 繁 / 简 ----------
// Pages are written in Traditional; when 简 is chosen every text node and label is converted
// character by character (1:1, so caption timing is unaffected). Originals are kept to switch back.
const ORIG = new WeakMap(), ATTRS = ['aria-label', 'title', 'data-tip'];
const toS = t => t.replace(/[㐀-鿿豈-﫿]/g, c => (window.T2S || {})[c] || c);
function convNode(n) {
  if (n.nodeType === 3) { const v = n.nodeValue, w = toS(v); if (w !== v) { if (!ORIG.has(n)) ORIG.set(n, v); n.nodeValue = w } return }
  if (n.nodeType !== 1 || n.id === 'cap') return;
  convAttrs(n);
  for (const c of n.childNodes) convNode(c);
}
function convAttrs(n) {
  for (const a of ATTRS) {
    const v = n.getAttribute(a); if (!v) continue;
    const w = toS(v); if (w === v) continue;
    const o = ORIG.get(n) || {}; if (!(a in o)) o[a] = v; ORIG.set(n, o); n.setAttribute(a, w);
  }
}
function restore(n) {
  if (n.nodeType === 3) { const o = ORIG.get(n); if (o !== undefined && toS(o) === n.nodeValue) n.nodeValue = o; return }
  if (n.nodeType !== 1) return;
  const o = ORIG.get(n); if (o) for (const [a, v] of Object.entries(o)) if (n.getAttribute(a) === toS(v)) n.setAttribute(a, v);
  for (const c of n.childNodes) restore(c);
}
new MutationObserver(ms => {
  if (G.script !== 's') return;
  for (const m of ms) {
    if (m.type === 'childList') m.addedNodes.forEach(convNode);
    else if (m.type === 'characterData') convNode(m.target);
    else if (m.target.closest && !m.target.closest('#cap')) convAttrs(m.target);
  }
}).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
function setScript(sc) {
  G.script = sc; saveG();
  document.documentElement.lang = sc === 's' ? 'zh-Hans' : 'zh-Hant';
  if (sc === 's') convNode(document.documentElement); else restore(document.documentElement);
  for (const b of document.querySelectorAll('.lang button')) b.setAttribute('aria-pressed', String(b.dataset.sc === sc));
  if (M && !$('player').hidden) { lastKey = ''; lastLine = -1; if (state === 'idle') idleView() }
}

// ---------- updates: service worker, offline status, auto-update setting ----------
// self.BUNDLED (set in version.js by builds that ship every file) means: no service worker, nothing to
// download, update checks off unless turned on; self.UPDATE_URL is then the version.js to compare with.
const autoUpd = () => typeof G.upd === 'boolean' ? G.upd : !self.BUNDLED;
let REG = null;
function updPref(v) { // the service worker reads this before installing a new version
  if ('caches' in window) return caches.open('prefs').then(c => c.put('autoupdate', new Response(v))).catch(() => {});
  return Promise.resolve();
}
// iOS Safari does not notice a changed version.js inside an unchanged sw.js, and GitHub Pages lets browsers
// cache files for 10 minutes. So a check reads version.js from the network (past the service worker and the
// HTTP cache) and, when it is newer, registers sw.js?v=<that version>: a new script URL always installs.
const verNum = v => String(v || '').split('.').map(n => +n || 0);
const newer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false };
const latestVer = async url => { const t = await (await fetch(url + '?fresh=' + Date.now(), { cache: 'no-store' })).text(); return (t.match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] || '' };
const swOpts = { updateViaCache: 'none' };
if (!self.BUNDLED && 'serviceWorker' in navigator) {
  const hadCtrl = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtrl) updReady('有新版本，點一下更新') });
  // keep an existing registration as it is: re-registering from an older page could undo a newer install
  updPref(autoUpd() ? '1' : '0').then(async () => await navigator.serviceWorker.getRegistration() || navigator.serviceWorker.register('sw.js?v=' + self.APP_VERSION, swOpts)).then(reg => {
    REG = reg; offlineStatus();
    const check = () => { if (autoUpd()) checkUpd(true) };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() });
    setInterval(check, 3600e3); setTimeout(check, 3000);
  }).catch(() => {});
}
if (self.BUNDLED) { if (autoUpd()) setTimeout(() => checkUpd(true), 3000) }
let checking = false;
async function checkUpd(quiet) {
  const say = t => { if (quiet) return; $('updmsg').textContent = t; if (!$('upd').classList.contains('ready')) { $('upd').dataset.tip = t; tipFlash($('upd')) } };
  if (checking) return say('檢查中…');
  checking = true; say('檢查中…');
  try {
    if (self.BUNDLED) {
      const v = await latestVer(self.UPDATE_URL);
      if (newer(v, self.APP_VERSION)) { updReady(`有新版本 ${v}，請向分享給你的人索取新的安裝檔。`); say(`有新版本 ${v}，請向分享給你的人索取新的安裝檔。`) }
      else say('已是最新版本。');
      return;
    }
    if (!REG) return say('無法檢查更新。');
    await updPref('once:' + (autoUpd() ? '1' : '0'));
    let v = ''; try { v = await latestVer('version.js') } catch (e) {}
    // the version the newest worker was registered for (sw.js?v=…); older installs registered plain sw.js
    const url = (REG.installing || REG.waiting || REG.active || {}).scriptURL || '';
    const have = (url.match(/[?&]v=([^&]+)/) || [])[1] || self.APP_VERSION;
    if (newer(v, have)) REG = await navigator.serviceWorker.register('sw.js?v=' + v, swOpts);
    else await REG.update();
    if (REG.installing || REG.waiting || newer(v, self.APP_VERSION)) say('正在下載新版本，完成後 ↻ 會出現紅點，再點一下即更新。');
    else { say('已是最新版本。'); updPref(autoUpd() ? '1' : '0') }
  } catch (e) { say('無法連線，請稍後再試。'); if (!self.BUNDLED) updPref(autoUpd() ? '1' : '0') }
  finally { checking = false }
}
$('autoupd').onchange = () => { G.upd = $('autoupd').checked; saveG(); if (!self.BUNDLED) updPref(G.upd ? '1' : '0'); $('updmsg').textContent = '' };
$('updnow').onclick = () => checkUpd(false);
function offlineStatus() {} // the offline-download icon was removed (2026-12-12); the service worker still caches everything
function tipFlash(el) { el.classList.add('tip-on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('tip-on'), 2500) }
function installHint() {
  const standalone = self.BUNDLED || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('install').textContent = standalone ? '' : ios
    ? '安裝到主畫面：在 Safari 點「分享」→「加入主畫面」。'
    : '安裝：在瀏覽器選單中選「安裝應用程式」或「加到主畫面」。';
  $('install').hidden = standalone;
}

// ---------- home: 常用 / 全部 / 藏曆 ----------
const CATS = ['咒語・聖號', '修法']; // 練習 groups, in display order (practices.json "cat"; "tab": "seq" lists it under 儀軌 instead, "none" only inside 儀軌)
const card = p => `<a class="pc${p.seq ? ' sq' : ''}" href="#${p.id}"><span class="ic">${esc(p.seq ? '軌' : p.title[0])}${p.img ? `<img src="img/thangka/${p.img}-h.jpg" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>
    <span><span class="t">${esc(p.title)}</span>${p.builtin ? '<span class="badge">內建</span>' : ''}${p.kind === 'text' ? '<span class="badge rd">閱讀</span>' : ''}<br><span class="s">${esc(p.subtitle)}</span></span><span class="go">›</span></a>`;
const starBtn = p => `<button class="star" data-fav="${p.id}" aria-pressed="${isFav(p.id)}" aria-label="${isFav(p.id) ? '從常用移除' : '加入常用'}">${isFav(p.id) ? '★' : '☆'}</button>`;
const seqCard = q => ({ id: 'seq:' + q.id, seq: true, builtin: !q.id.startsWith('u'), title: q.title, subtitle: q.subtitle || seqInfo(q) });
const anyById = id => id.startsWith('seq:') ? (q => q && seqCard(q))(seqById(id.slice(4))) : LIST.find(p => p.id === id);
async function loadList() {
  if (LIST.length) return;
  const [a, b] = await Promise.all([fetch('practices.json').then(r => r.json()), fetch('rituals.json').then(r => r.json()).catch(() => [])]);
  LIST = a; RIT = b; pruneToList(); offlineStatus();
}
const seqById = id => RIT.find(r => r.id === id) || G.seqs.find(q => q.id === id) || (window.SYNCSEQ && SYNCSEQ.id === id ? SYNCSEQ : undefined); // SYNCSEQ: the 共修 leader's own ritual
const seqInfo = q => { const n = q.items.filter(it => it.p).length, t = q.items.length - n; return n ? `${n} 個練習${t ? `・${t} 段尚無錄音（略過）` : ''}` : '還沒有內容' };
async function home() {
  try { sessionStorage.removeItem('paw:ret'); for (const k of Object.keys(sessionStorage)) if (k.startsWith('paw:skip:')) sessionStorage.removeItem(k) } catch (e) {}
  stopAll(); state = 'idle'; M = null;
  $('player').hidden = true; $('editor').hidden = true; $('reader').hidden = true; $('about').hidden = true; $('settings').hidden = true; $('home').hidden = false; $('back').hidden = true; rstop(); document.querySelector('main').classList.add('tabsOn');
  await loadList();
  renderHome(); installHint(); offlineStatus();
  document.title = '蘭老師持誦';
}
function renderHome() {
  if (!G.tab) G.tab = G.favs.length ? 'fav' : 'all';
  const tab = G.tab;
  for (const b of $('tabs').children) b.setAttribute('aria-selected', String(b.dataset.t === tab));
  for (const t of TABS) $('p-' + t).hidden = t !== tab;
  $('home').classList.toggle('cnt', tab === 'cnt'); if (tab === 'cnt') Counter.show(G, saveG); else Counter.hide();
  const favs = G.favs.map(anyById).filter(Boolean);
  $('favs').innerHTML = favs.map(p => `<li class="pcw" data-id="${p.id}"><button class="grip" aria-label="拖動或用方向鍵調整順序">≡</button>${card(p)}${starBtn(p)}</li>`).join('');
  $('favEmpty').hidden = favs.length > 0; $('favHint').hidden = favs.length < 2;
  const lib = LIST.filter(p => !p.tab), catOf = p => p.cat || '其他';
  const cats = [...new Set([...CATS, ...lib.map(catOf)])];
  $('lib').innerHTML = lib.filter(p => p.top).map(p => `<li class="pcw">${card(p)}${starBtn(p)}</li>`).join('') + cats.map(c => (ps => ps.length ? `<li class="cat">${esc(c)}</li>` + ps.map(p => `<li class="pcw">${card(p)}${starBtn(p)}</li>`).join('') : '')(lib.filter(p => !p.top && catOf(p) === c))).join('');
  const sq = q => `<li class="pcw">${card(seqCard(q))}${starBtn(seqCard(q))}</li>`;
  $('seqs').innerHTML = RIT.map(sq).join('') + LIST.filter(p => p.tab === 'seq').map(p => `<li class="pcw">${card(p)}${starBtn(p)}</li>`).join('') + G.seqs.map(q => `<li class="pcw">${card(seqCard(q))}<button class="star del" data-del="${q.id}" aria-label="刪除「${esc(q.title)}」" data-tip="刪除"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 5.5h13M8 5.5V3.5h4v2M5.5 5.5l.8 11h7.4l.8-11M8.5 8.5v5M11.5 8.5v5"/></svg></button>${starBtn(seqCard(q))}</li>`).join('');
  if (tab === 'cal') calendar();
}
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) { G.tab = b.dataset.t; saveG(); renderHome(); scrollTo(0, 0) } };
$('home').addEventListener('click', e => {
  const d = e.target.closest('.del[data-del]');
  if (d) { // two taps: the first turns it red and asks, the second deletes
    if (!d.classList.contains('armed')) { d.classList.add('armed'); d.dataset.tip = '再點一次刪除'; tipFlash(d); setTimeout(() => { d.classList.remove('armed'); d.dataset.tip = '刪除' }, 4000); return }
    delSeq(d.dataset.del); renderHome(); return }
  const b = e.target.closest('.star[data-fav]'); if (!b) return;
  toggleFav(b.dataset.fav); renderHome();
});
// drag to reorder favourites (pointer events: mouse, touch and pen), arrow keys on the handle
function sortable(list, commit) {
  list.addEventListener('pointerdown', e => {
    const h = e.target.closest('.grip'); if (!h) return;
    e.preventDefault();
    const li = h.closest('li'), off = e.clientY - li.getBoundingClientRect().top;
    li.classList.add('drag');
    const move = ev => {
      const y = ev.clientY, prev = li.previousElementSibling, next = li.nextElementSibling;
      if (prev) { const r = prev.getBoundingClientRect(); if (y < r.top + r.height / 2) list.insertBefore(li, prev) }
      if (next) { const r = next.getBoundingClientRect(); if (y > r.top + r.height / 2) list.insertBefore(next, li) }
      li.style.transform = ''; li.style.transform = `translateY(${y - off - li.getBoundingClientRect().top}px)`;
    };
    // listen on window: moving the row in the DOM would drop pointer capture
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); li.style.transform = ''; li.classList.remove('drag'); commit() };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  list.addEventListener('keydown', e => {
    const h = e.target.closest('.grip'); if (!h || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); const li = h.closest('li');
    if (e.key === 'ArrowUp' && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
    if (e.key === 'ArrowDown' && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
    h.focus(); commit();
  });
}
sortable($('favs'), () => { const shown = [...$('favs').children].map(li => li.dataset.id); G.favs = [...shown, ...G.favs.filter(f => !shown.includes(f))]; saveG() });
sortable($('eitems'), () => { const q = editing(); if (!q) return; const by = Object.fromEntries(q.items.map(it => [it.k, it])); q.items = [...$('eitems').children].map(li => by[li.dataset.k]); saveG() });

// ---------- 藏曆: 施放龍王食子 dates ----------
const NAGA = {
  1: { g: [7, 9, 14, 16, 25], b: [2, 8, 15, 23], n: '聽法行法之時，宜' },
  2: { g: [7, 10, 13, 21], b: [2, 15, 16, 22, 30], n: '為甦醒時，若施放龍王食子，一切皆為自他所役使' },
  3: { g: [12, 22, 25], b: [8, 15], n: '為龍商議時，若施放龍王食子，食物現為甘露，自他二者獲得大印' },
  4: { g: [11, 16, 23, 25, 30], b: [1, 7, 9, 10, 15], n: '為龍守護戒時，若施放龍王食子，一切龍皆作助伴；不宜之日施放，食物觀為毒，忌' },
  5: { g: [1, 7, 19, 23, 25], b: [6, 9], n: '為作事業時，若施放龍王食子，助益施予悉地；不宜之日，食物觀為血液' },
  6: { g: [18, 25, 29, 30], b: [6, 19, 23], n: '為尋糧食時' },
  7: { g: [1, 11, 16, 21, 23, 29], b: [9, 10, 19], n: '為收攝谷精時，若施放龍王食子，能脫饑饉劫' },
  8: { g: [2, 8, 12, 27, 29], b: [1, 2, 18, 19], n: '為穿衣時，施放龍王食子，將出生衣服圓滿的悉地' },
  9: { g: [2, 12, 17], b: [6, 16, 26], n: '為收攝樹精時，若施放龍王食子，具足受用；不宜之日施放，產生觀食物為熾然的火焰之毒，忌' },
  10: { g: [], b: [], n: '諸龍睡眠，無宜或不宜，若施放龍王食子，無利無害' },
  11: { g: [1, 9, 12, 21], b: [], n: '為作事業時；無不宜' },
  12: { g: [2, 8, 16, 17, 19], b: [21, 25], n: '為攝食守戒時' },
};
const CN = '〇一二三四五六七八九十';
const cnNum = n => n <= 10 ? CN[n] : n < 20 ? '十' + CN[n - 10] : n % 10 ? CN[Math.floor(n / 10)] + '十' + CN[n % 10] : CN[n / 10] + '十';
const cnDay = n => n <= 10 ? '初' + CN[n] : cnNum(n);
const ANIMAL = { Mouse: '鼠', Rat: '鼠', Ox: '牛', Tiger: '虎', Rabbit: '兔', Hare: '兔', Dragon: '龍', Snake: '蛇', Horse: '馬', Sheep: '羊', Monkey: '猴', Bird: '雞', Rooster: '雞', Dog: '狗', Pig: '豬' };
const ELEM = { Wood: '木', Fire: '火', Earth: '土', Iron: '鐵', Water: '水' };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayAt = (str, k) => { const [y, m, d] = str.split('-').map(Number); return ymd(new Date(y, m - 1, d + k, 12)) };
const kind = (m, d) => { const r = NAGA[m] || { g: [], b: [] }, g = r.g.includes(d), b = r.b.includes(d); return g && b ? 'x' : g ? 'g' : b ? 'b' : '' };
const WK = '日一二三四五六';
const GENDER = { Male: '陽', Female: '陰' };
let calStart = '', calSel = '';
// One Tibetan month, with each civil day's lunar dates (two when the next lunar day is omitted;
// the omitted day's observances are shown on the day before it).
function tibMonth(TC, at) {
  const mon = new TC.TibetanMonth(at + 'T12:00:00'); mon.getDays();
  const days = mon.days.map((d, i) => {
    const next = mon.days[i + 1], dates = [d.date];
    if (i === 0) for (let k = 1; k < d.date; k++) dates.unshift(k);
    if (next) for (let k = d.date + 1; k < next.date; k++) dates.push(k);
    if (!next) for (let k = d.date + 1; k <= 30; k++) dates.push(k);
    return { w: ymd(d.westernDate), date: d.date, dates, lead: d.isLeapDay, dbl: d.isDoubledDay };
  });
  return { mon, days };
}
const tibLabel = (mon, d) => `${mon.isLeapMonth ? '閏' : ''}${cnNum(mon.month)}月${cnDay(d.date)}`;
function calendar() {
  const TC = window.tibetanCalendarCalculator, TD = window.TIBDAYS; if (!TC || !TD) { $('ctoday').textContent = '藏曆無法載入。'; return }
  const today = ymd(new Date()), td = new TC.TibetanDate(today + 'T12:00:00');
  const { mon, days } = tibMonth(TC, calStart || today);
  if (!calSel || calSel < mon.startDateStr || calSel > mon.endDateStr) calSel = days.some(d => d.w === today) ? today : '';
  // next favourable day from today
  let nx = null;
  for (let i = 0; i < 400 && !nx; i++) {
    const w = dayAt(today, i), t = new TC.TibetanDate(w + 'T12:00:00');
    if (!t.monthObj.isLeapMonth && kind(t.month, t.date) === 'g') nx = { w, t };
  }
  const tk = td.monthObj.isLeapMonth ? '' : kind(td.month, td.date);
  const tm = tibMonth(TC, today), tday = tm.days.find(d => d.w === today);
  const tobs = tday ? TD.observances(td.month, td.monthObj.isLeapMonth, tday.dates) : [];
  $('ctoday').innerHTML = `今天是藏曆 <b>${td.monthObj.isLeapMonth ? '閏' : ''}${cnNum(td.month)}月${cnDay(td.date)}</b>${tobs.length ? `・<b>${tobs.map(o => esc(o.t)).join('・')}</b>` : ''}${tk === 'g' ? '，<b>宜</b>施放龍王食子。' : tk === 'b' ? '，不宜施放龍王食子。' : '。'}`
    + (nx && tk !== 'g' ? `<br>下一個龍王吉日：<b>${+nx.w.slice(5, 7)}月${+nx.w.slice(8)}日（週${WK[new Date(nx.w + 'T12:00:00').getDay()]}）</b>，藏曆${cnNum(nx.t.month)}月${cnDay(nx.t.date)}` : '');
  const y = mon.yearObj;
  $('ctitle').innerHTML = `藏曆${mon.isLeapMonth ? '閏' : ''}${cnNum(mon.month)}月<small>${y.tibYearNum} 年・${ELEM[y.element] || ''}${ANIMAL[y.animal] || ''}年・西曆 ${mon.startDateStr.slice(5).replace('-', '/')} – ${mon.endDateStr.slice(5).replace('-', '/')}</small>`;
  const sm = TD.MONTHS[mon.month];
  $('cmonth').innerHTML = mon.isLeapMonth ? `<b>閏月</b>：本月為閏${cnNum(mon.month)}月，節日與龍王吉凶日依傳統在其後的正${cnNum(mon.month)}月（非閏月）。`
    : sm ? `<b>${esc(sm.t)}</b>：${esc(sm.d)}` : '';
  $('cmonth').hidden = !$('cmonth').innerHTML;
  const first = new Date(mon.startDateStr + 'T12:00:00').getDay();
  let h = [...WK].map(c => `<div class="wd">${c}</div>`).join('') + '<div></div>'.repeat(first);
  for (const d of days) {
    const k = mon.isLeapMonth ? '' : d.dates.map(n => kind(mon.month, n)).filter(Boolean)[0] || '';
    const obs = TD.observances(mon.month, mon.isLeapMonth, d.dates), big = obs.some(o => o.big || o.annual);
    const mark = obs.length ? `<i class="dot${big ? ' big' : obs.some(o => o.tsok) ? ' tsok' : ''}"></i>` : '';
    h += `<button class="d ${k}${d.w === today ? ' now' : ''}${d.w === calSel ? ' sel' : ''}" data-w="${d.w}" aria-label="${+d.w.slice(5, 7)}月${+d.w.slice(8)}日，藏曆${tibLabel(mon, d)}${obs.length ? '，' + obs.map(o => o.t).join('、') : ''}">`
      + `<span class="w">${+d.w.slice(8)}</span><span class="t${d.dates.length > 1 ? ' two' : ''}">${d.dates.map(cnDay).join('/')}</span>${mark}</button>`;
  }
  $('cgrid').innerHTML = h;
  const r = NAGA[mon.month];
  $('cnote').innerHTML = `<b>龍王食子・${cnNum(mon.month)}月</b>：${r.g.length ? `${r.g.map(cnDay).join('、')}日，` : ''}${r.n}。${r.b.length ? `不宜：${r.b.map(cnDay).join('、')}日。` : ''}`;
  calDay(mon, days);
  $('cprev').onclick = () => { calStart = dayAt(mon.startDateStr, -1); calSel = ''; calendar() };
  $('cnext').onclick = () => { calStart = dayAt(mon.endDateStr, 1); calSel = ''; calendar() };
  $('ctoday2').hidden = days.some(d => d.w === today);
  $('ctoday2').onclick = () => { calStart = ''; calSel = today; calendar() };
  $('cgrid').onclick = e => {
    const b = e.target.closest('button.d'); if (!b) return;
    calSel = b.dataset.w;
    for (const x of $('cgrid').querySelectorAll('.sel')) x.classList.remove('sel');
    b.classList.add('sel'); calDay(mon, days);
    $('cday').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
}
// detail panel for the selected day
function calDay(mon, days) {
  const TD = window.TIBDAYS, d = days.find(x => x.w === calSel), el = $('cday');
  if (!d) { el.hidden = true; return }
  el.hidden = false;
  const wd = new Date(d.w + 'T12:00:00'), y = mon.yearObj;
  const obs = TD.observances(mon.month, mon.isLeapMonth, d.dates);
  const notes = [];
  if (d.dbl) notes.push(`重日：本月有兩天都是藏曆${cnDay(d.date)}，這是${d.lead ? '第一天' : '第二天'}；節日與宜忌兩天都標示。`);
  if (d.dates.length > 1) notes.push(`缺日：本月曆算沒有${d.dates.filter(n => n !== d.date).map(cnDay).join('、')}，其節日與宜忌標示在前一天，也就是本日。`);
  // 龍王食子 for every lunar date on this civil day
  let naga = '', nagaGood = false;
  if (!mon.isLeapMonth) {
    const r = NAGA[mon.month], ks = d.dates.map(n => [n, kind(mon.month, n)]);
    const g = ks.some(([, k]) => k === 'g' || k === 'x'), b = ks.some(([, k]) => k === 'b' || k === 'x');
    nagaGood = g && !b;
    naga = g && b ? '原文同時列為宜與不宜。' : g ? `<b>宜</b>施放龍王食子。${esc(r.n)}。` : b ? '不宜施放龍王食子。' : '';
  }
  const links = new Map();
  for (const o of obs) for (const id of o.link || []) links.set(id, '');
  if (nagaGood) links.set('longwang-shizi', '');
  for (const id of [...links.keys()]) if (!anyById(id)) links.delete(id);
  const name = id => anyById(id).title;
  el.innerHTML = `<h3>${wd.getFullYear()} 年 ${wd.getMonth() + 1} 月 ${wd.getDate()} 日・週${WK[wd.getDay()]}</h3>`
    + `<p class="tib">藏曆 <b>${tibLabel(mon, d)}</b>${d.dates.length > 1 ? `（含缺日${d.dates.filter(n => n !== d.date).map(cnDay).join('、')}）` : ''}<br><small>${y.tibYearNum} 年・${ELEM[y.element] || ''}${ANIMAL[y.animal] || ''}年（${GENDER[y.gender] || ''}${ELEM[y.element] || ''}）・第 ${y.rabjungCycle} 勝生周第 ${y.rabjungYear} 年</small></p>`
    + (obs.length ? `<ul class="obs">${obs.map(o => `<li class="${o.big ? 'big' : ''}"><b>${esc(o.t)}</b>${o.tsok ? `<span class="chip">${esc(o.tsokName || '薈供日')}</span>` : ''}<br>${esc(o.d)}</li>`).join('')}</ul>` : '')
    + (TD.MONTHS[mon.month] && !mon.isLeapMonth ? `<p class="mo">本日在<b>${esc(TD.MONTHS[mon.month].t)}</b>中。</p>` : '')
    + (obs.length || naga ? notes : []).map(n => `<p class="nt">${n}</p>`).join('')
    + (naga ? `<p class="naga"><b>龍王食子</b>：${naga}</p>` : '')
    + (links.size ? `<p class="go">${[...links.keys()].map(id => `<a href="#${id}">打開${esc(name(id))} ›</a>`).join('')}</p>` : '');
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- player ----------
// on = number of beads lit (the current chant counts as lit)
function beads(on, total) {
  const k = Math.max(1, Math.min(total, 108)), R = 86, lit = total <= 108 ? on : Math.ceil(on / total * 108);
  let s = '';
  for (let i = 0; i < k; i++) {
    const a = -Math.PI / 2 + i * 2 * Math.PI / k, x = 100 + R * Math.cos(a), y = 100 + R * Math.sin(a), r0 = k > 60 ? 3.2 : k > 25 ? 4.6 : 6.5, f = i < lit, now = i === lit - 1;
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${now ? r0 * 1.35 : r0}" fill="${now ? '#fff0b8' : f ? '#f6cf6b' : '#ffffff22'}" stroke="${f ? '#b9781a' : '#ffffff33'}"/>`;
  }
  $('beads').innerHTML = s + `<circle cx="100" cy="${100 - R - 11}" r="5" fill="#b4231b"/>`;
}
// 咒 and 偈 lines stay whole where the screen allows (fitV); prose (開示, 祈請) wraps freely.
// A line is verse-like when it has no inner punctuation (a mantra, a spaced verse, one short phrase),
// when every phrase is short, or when most phrases have the same length (5- or 7-character verses).
function verseLine(l) {
  l = l.trim(); if (!/[，。、！？；：]./u.test(l)) return true;
  const n = l.split(/[，。、！？；：「」（）！\s]+/u).filter(Boolean).map(p => [...p].length);
  if (Math.max(...n) <= 9) return true;
  const c = {}; n.forEach(x => c[x] = (c[x] || 0) + 1);
  const [m, k] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return +m <= 11 && k / n.length >= 0.6;
}
const isVerse = (kind, l) => kind === 'chant' || (kind !== 'note' && verseLine(l));
// phrases of a line: each ends with its punctuation or the space after it, so a wrap falls only between phrases
const phrases = l => l.match(/[，。、！？；：」）]+\s*|\s+|[^，。、！？；：」）\s]+[，。、！？；：」）]*\s*/gu) || [];
// caption tokens: a seed-syllable glyph written {om} in the text (img/syl/om.png), a Latin syllable, or one character
const toks = l => l.match(/\{[a-z]+\}|[A-Za-z]+|[\s\S]/gu) || [];
const syl = w => /^\{[a-z]+\}$/.test(w) ? `<u class="syl" style="--g:url(img/syl/${w.slice(1, -1)}.png)" role="img" aria-label="${w.slice(1, -1)}"></u>` : '';
const tokHtml = (l, cell) => toks(l).map(w => syl(w) || cell(w)).join('');
// a line written {fig:name} in a text is a visualization picture, img/viz/name.jpg: folded by default, tap to open, tap the picture to enlarge
const fig = l => { const m = /^\{fig:([\w-]+)\}$/.exec(l.trim()); return m ? `<details class="vizd"><summary>觀想示意圖</summary><button class="viz" data-viz="${m[1]}" aria-label="放大觀想示意圖"><img src="img/viz/${m[1]}.jpg" alt="觀想示意圖" loading="lazy"></button></details>` : '' };
const vhtml = (l, cell) => phrases(l).map(p => `<em class="vp">${tokHtml(p, cell)}</em>`).join('<wbr>'); // <wbr>: a line may wrap between phrases, never inside one
// split words into the fewest lines of about max characters each, as even as possible (a Latin syllable counts as one)
function wgroups(w, max) {
  const n = w.map(x => (x.match(/[A-Za-z]+|\S/gu) || []).length), tot = n.reduce((a, b) => a + b, 0), k = Math.min(w.length, Math.ceil(tot / max));
  if (k <= 1) return [w];
  let best = null; // contiguous k groups minimising the longest one
  const go = (i, g, acc, mx) => {
    if (g === k - 1) { const r = n.slice(i).reduce((a, b) => a + b, 0), m = Math.max(mx, r); if (!best || m < best.m) best = { m, c: [...acc, i] }; return }
    for (let j = i + 1; j <= w.length - (k - 1 - g); j++) go(j, g + 1, [...acc, i], Math.max(mx, n.slice(i, j).reduce((a, b) => a + b, 0)));
  };
  go(0, 0, [], 0);
  return best.c.map((a, i) => w.slice(a, best.c[i + 1]));
}
function lines(text, kind) {
  const res = [];
  for (const src of text.split('\n')) {
    if (!src.trim()) continue;
    const v = isVerse(kind, src), out = []; let cur = '';
    for (const ch of src) { cur += ch; if (PUN.includes(ch)) { out.push(cur); cur = '' } }
    if (cur.trim()) out.push(cur);
    for (const l of out) {
      const w = l.trim().split(' ');
      if (v) for (const g of wgroups(w, 12)) res.push({ t: g.join(' '), v }); // 咒・偈: whole words, about 12 characters a line
      else if (w.length > 5) { for (let i = 0; i < w.length; i += 4) res.push({ t: w.slice(i, i + 4).join(' '), v }) } else res.push({ t: l, v });
    }
  }
  return res;
}
function capHTML(text, kind) {
  let i = 0;
  const cell = ch => ch === ' ' ? '<i></i>' : PUN.includes(ch) ? `<b class="pu">${ch}</b>` : `<span data-i="${i++}">${esc(ch)}</span>`;
  return lines(text, kind).map(({ t, v }, li) => `<span class="ln${v ? ' v' : ''}" data-l="${li}">` + (v ? vhtml(t, cell) : tokHtml(t, cell)) + '</span>').join('');
}
// Shrink each verse line (.v) to fit the width, down to 15px; a line still too long then wraps between phrases,
// each phrase shrunk to fit if it must. A phrase too long even at 15px wraps freely (.wrap).
function fitV(root) {
  if (!root || !root.clientWidth) return;
  const ls = [...root.querySelectorAll('.v')]; if (!ls.length) return;
  for (const l of ls) { l.style.removeProperty('--fs'); l.classList.remove('wrap'); l.classList.add('nw') }
  const rg = document.createRange(), m = ls.map(l => {
    const cs = getComputedStyle(l), pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    rg.selectNodeContents(l);
    return { l, av: l.clientWidth - pad - 2, w: rg.getBoundingClientRect().width, fs: parseFloat(cs.fontSize), p: Math.max(0, ...[...l.querySelectorAll('.vp')].map(e => e.getBoundingClientRect().width)) };
  });
  for (const x of m) {
    const { av, w, fs, p } = x; x.l.classList.remove('nw'); x.s = 1; x.br = false;
    if (av <= 0 || w <= av) continue;
    const lo = Math.min(1, 15 / fs); x.s = av / w >= lo ? av / w : p > av ? Math.max(lo, av / p) : 1; x.br = w * x.s > av;
  }
  // In the reader (one <p> per source line) the lines of a passage share one size: if any of them must wrap,
  // all stay full size (a phrase too long for the width wraps freely); otherwise all take the smallest size among them.
  const grp = new Map();
  for (const x of m) if (x.l.tagName === 'P') { const g = grp.get(x.l.parentNode) || []; g.push(x); grp.set(x.l.parentNode, g) }
  for (const g of grp.values()) {
    if (g.some(x => x.br || x.p > x.av)) { for (const x of g) x.s = 1 }
    else { const s = Math.min(...g.map(x => x.s)); for (const x of g) x.s = s }
  }
  for (const { l, av, p, s } of m) {
    if (s < 1) l.style.setProperty('--fs', (Math.floor(s * 990) / 1000).toFixed(3));
    if (p * s > av) l.classList.add('wrap');
  }
}
// ---------- 佛像 (img/thangka.json): head thumbnails on cards, full image in the player instead of captions ----------
let ART = null;
const loadArt = () => ART || (ART = fetch('img/thangka.json').then(r => r.json()).catch(() => { ART = null; return {} }));
const imgOf = pid => (LIST.find(p => p.id === String(pid).split('~')[0]) || {}).img || '';
// Narrow screens show captions or the image (G.view); wide landscape screens can show both side by side (G.wview, default both).
const WIDE = matchMedia('(min-width: 960px) and (orientation: landscape)');
let artPid = '';
// 打坐 shows a deity image of the person's choice (G.sitImg), never captions
const SITART = '@sit', SITIMGS = ['shijia', 'guanyin', 'qianshou', 'wenshu', 'puxian', 'dizang', 'dashizhi', 'mile', 'xukongzang', 'zhunti', 'baidumu', 'lvdumu', 'amituo', 'yaoshi', 'lianshi', 'jingang-saduo', 'dari', 'pilu', 'baisangai', 'molizhi', 'boruo'];
const sitImg = () => SITIMGS.includes(G.sitImg) ? G.sitImg : 'shijia';
function setArt(pid) {
  artPid = pid; const sit = pid === SITART; $('artpick').hidden = !sit;
  const k = sit ? sitImg() : imgOf(pid), v = sit ? 'img' : WIDE.matches ? G.wview : G.view;
  const img = !!k && v !== 'cap', cap = !img || v === 'both', card = $('cap').closest('.card'), was = card.className;
  $('art').hidden = !img; $('cap').parentNode.hidden = !cap; card.classList.toggle('split', img && cap);
  for (const b of $('viewmode').children) b.setAttribute('aria-pressed', String(b.dataset.v === 'img' ? img : cap));
  if (card.className !== was) recenter();
  if (k && $('art').dataset.k !== k) {
    $('art').dataset.k = k; $('artimg').src = `img/thangka/${k}.jpg`; $('artname').textContent = '';
    loadArt().then(A => { if ($('art').dataset.k === k) { const n = (A[k] || {}).name || ''; $('artname').textContent = n; $('artimg').alt = n } });
  }
}
async function zoom(k) {
  if (!k) return;
  const A = await loadArt(), a = A[k] || {};
  $('zimg').src = `img/thangka/${k}.jpg`; $('zcap').textContent = a.name || a.title || ''; $('ztitle').textContent = a.title || ''; $('ztitle').hidden = !a.name || !a.title || (a.credit || '').includes(a.title); $('zcred').textContent = a.credit || '';
  $('zlink').href = a.url || '#'; $('zlink').hidden = !a.url; $('zoom').hidden = false;
}
// free sections: the text is shown whole and still, nothing is coloured
function still(sec) {
  const cap = $('cap'), key = sec.id + ':free';
  if (lastKey === key) return;
  cap.innerHTML = capHTML(sec.text, sec.kind); cap.classList.add('still'); lastKey = key; lastLine = -1; cap.style.transform = 'translateY(0)'; setArt(sec.pid);
}
function paint(sec, T, tb, end, key) {
  const cap = $('cap'); cap.classList.remove('still');
  if (lastKey !== key) { cap.innerHTML = capHTML(sec.text, sec.kind); lastKey = key; lastLine = -1; cap.style.transform = 'translateY(0)'; setArt(sec.pid) }
  const sp = cap.querySelectorAll('span[data-i]'); let curLine = 0;
  for (let i = 0; i < sp.length; i++) {
    const a = T[i], b = i + 1 < T.length ? T[i + 1] : Math.min(a + 0.5, end);
    const p = tb <= a ? 0 : tb >= b ? 1 : (tb - a) / (b - a);
    sp[i].className = p >= 1 ? 'done' : ''; sp[i].style.setProperty('--p', (p * 100).toFixed(0) + '%');
    if (tb >= a) curLine = +sp[i].closest('.ln').dataset.l;
  }
  if (curLine !== lastLine) {
    lastLine = curLine;
    for (const l of cap.querySelectorAll('.ln')) l.classList.toggle('on', +l.dataset.l === curLine);
    const el = cap.querySelector(`.ln[data-l="${curLine}"]`);
    if (el) centerLine(el);
  }
}
// keep the current caption line in the middle of the caption window, whatever its height
const centerLine = el => { $('cap').style.transform = `translateY(${-Math.max(0, el.offsetTop - $('cap').parentNode.clientHeight / 2 + el.offsetHeight / 2)}px)` };
function recenter() { const el = $('cap').querySelector('.ln.on'); if (el) centerLine(el) }
// full-screen captions: the caption card fills the screen above the transport buttons
function setFull(on) {
  if (document.body.classList.contains('full') === on) return;
  document.body.classList.toggle('full', on); $('fsb').setAttribute('aria-label', on ? '離開全螢幕' : '全螢幕'); $('fsb').title = $('fsb').getAttribute('aria-label');
  const d = document.documentElement;
  try { if (on && d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen().catch(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {}) } catch (e) {}
  requestAnimationFrame(recenter);
}
// refit verse lines when the captions or the reading text are replaced, or their width changes (rotation, split view, full screen)
new MutationObserver(() => { fitV($('cap')); recenter() }).observe($('cap'), { childList: true });
{ const W = new WeakMap(); const ro = new ResizeObserver(es => { for (const e of es) { const w = Math.round(e.contentRect.width); if (W.get(e.target) === w) continue; W.set(e.target, w); fitV(e.target); if (e.target.id === 'cap') recenter() } }); ro.observe($('cap')); ro.observe($('rdoc')) }
const fmt = d => { d = Math.round(d); return `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}` };
// Each row: ▶ (start from here; the only control that starts playback) · title · in a ritual, a 本次播放 checkbox at the far
// right (✓ plays, ✕ skipped this time). A ritual item's header folds its sections away (tap the title; folded by default).
let OPEN = new Set();
let curSi = -1;
function markCur(si = curSi) { // the playing section's row, and its item's header (folded or not)
  curSi = si; const g = si >= 0 && M.sections[si] ? M.sections[si].gi : undefined;
  for (const li of $('outline').children) li.classList.toggle('cur', (li.dataset.i != null && +li.dataset.i === si) || (g != null && li.dataset.g === String(g)));
}
function outline() {
  let h = '', g = null, n = 0;
  const seq = !!M.seq, skb = (key, name) => { if (!seq) return ''; const on = !SKIP.has(String(key));
    return `<button class="skp" role="checkbox" data-skip="${esc(String(key))}" aria-checked="${on}" aria-label="本次播放「${esc(name)}」" data-tip="${on ? '本次播放' : '本次略過'}"></button>` };
  const sk = '<small>本次略過</small>', pl = (i, name) => `<button class="pl" data-s="${i}" aria-label="從「${esc(name)}」開始播放">▶</button>`;
  M.sections.forEach((s, i) => {
    if (s.kind === 'text') { h += `<li class="txt"><span class="nm">${esc(s.label)}<small>尚無錄音，播放時略過</small></span></li>`; g = null; return }
    const itemOff = seq && s.gi != null && SKIP.has(String(s.gi));
    if (s.group && s.gi !== g) { g = s.gi; const open = OPEN.has(String(s.gi)) && !itemOff;
      h += `<li class="grp${itemOff ? ' skip' : ''}" data-g="${esc(String(s.gi))}"><span class="row">${itemOff ? '<span></span>' : pl(i, s.group)}`
        + `<button class="gt" data-tog="${esc(String(s.gi))}" aria-expanded="${open}"${itemOff ? ' disabled' : ''}><span class="nm">${esc(s.group)}${itemOff ? sk : ''}</span>${itemOff ? '' : '<span class="chev" aria-hidden="true"></span>'}</button></span>${skb(s.gi, s.group)}</li>` }
    if (itemOff && s.group) return;
    if (seq && s.group && !OPEN.has(String(s.gi))) return; // folded
    const own = s.group ? s.id : s.gi, off = seq && SKIP.has(String(own)), cls = [s.group && 'in', off && 'skip'].filter(Boolean).join(' ');
    if (s.kind === 'read' && M.text) { h += `<li data-i="${i}"><span class="row">${pl(i, s.label)}<span class="nm">${esc(s.label)}${s.count > 1 ? `<small>× ${s.count}</small>` : ''}</span></span></li>`; return }
    if (s.kind === 'read') { h += `<li class="read grp${s.group ? ' in' : ''}${off ? ' skip' : ''}"><span class="row"><span class="no">📖</span><span class="nm">${esc(s.label)}${off ? sk : '<small>閱讀・播放到這裡會暫停</small>'}</span>${off ? '' : `<button class="openread" data-read="${i}">開啟閱讀</button>`}</span>${skb(own, s.label)}</li>`; return }
    if (off) { h += `<li data-i="${i}" class="${cls}"><span class="row"><span></span><span class="nm">${esc(s.label)}${sk}</span></span>${skb(own, s.label)}</li>`; return }
    if (s.kind === 'sit') { const m = countOf(s);
      h += `<li data-i="${i}"${cls ? ` class="${cls}"` : ''}><span class="row">${pl(i, s.label)}<span class="nm">${esc(s.label)}<small>${m ? `定時 ${m} 分` : '不定時'}</small></span></span>${skb(own, s.label)}
      <span class="ctl"><span class="presets">${[0, 10, 15, 20, 40, 60].map(v => `<button data-p="${v}" data-c="${s.id}" aria-pressed="${m === v}">${v || '不定時'}</button>`).join('')}</span><input type="number" inputmode="numeric" min="1" max="${SITMAX}" value="${m || ''}" placeholder="—" data-c="${s.id}" aria-label="打坐分鐘數"> 分</span></li>`; return }
    h += `<li data-i="${i}"${cls ? ` class="${cls}"` : ''}>
    <span class="row">${pl(i, s.label)}
    <span class="nm">${esc(s.label)}<small>${s.free ? `盡力念誦・${fmt(s.end - s.start)}` : s.kind === 'chant' ? `錄音 ${s.cuts.length} 遍・本次 ${countOf(s)} 遍` : fmt(s.end - s.start)}</small></span></span>${skb(own, s.label)}
    ${s.kind === 'chant' && !s.free ? `<span class="ctl"><span class="presets">${[...new Set(s.count === s.cuts.length ? [s.count, 7, 21, 108] : [s.count, s.cuts.length, 7, 21, 108])].map(n => `<button data-p="${n}" data-c="${s.id}" aria-pressed="${countOf(s) === n}"${n === s.count ? ' title="預設遍數"' : ''}>${n === s.count && s.count === s.cuts.length ? '原 ' + n : n}</button>`).join('')}</span><input type="number" inputmode="numeric" min="1" max="1080" value="${countOf(s)}" data-c="${s.id}" aria-label="${esc(s.label)}次數"> 遍</span>` : ''}</li>`;
  });
  $('outline').innerHTML = h || '<li class="txt"><span class="nm">還沒有內容。點上方「編輯」加入練習。</span></li>';
  markCur();
}
// playable sections (text-only items are skipped)
// 本次略過: in a ritual, any item or any section of an item can be skipped for now (kept for this browser session only, cleared on the next visit)
let SKIP = new Set();
const skipKey = () => 'paw:skip:' + PID;
function loadSkip() { SKIP = new Set(); if (!PID.startsWith('seq:')) return; try { SKIP = new Set(JSON.parse(sessionStorage.getItem(skipKey()) || '[]')) } catch (e) {} }
const skipped = s => !!s && SKIP.size > 0 && ((s.gi != null && SKIP.has(String(s.gi))) || (s.group && SKIP.has(s.id))); // a whole ritual item (gi) or one of its sections (id)
function toggleSkip(gi) {
  if (SKIP.has(gi)) SKIP.delete(gi); else SKIP.add(gi);
  try { sessionStorage.setItem(skipKey(), JSON.stringify([...SKIP])) } catch (e) {}
  M.order = M.sections.map((s, i) => i).filter(i => playable(i));
  outline(); if (state === 'idle') idleView(); countsChanged();
}
const playable = i => M.sections[i] && M.sections[i].kind !== 'text' && (M.sections[i].kind !== 'read' || !!M.text) && !skipped(M.sections[i]); // includes 打坐 (sit); a text practice's steps
const fwd = i => { for (; i < M.sections.length; i++) if (playable(i)) return i; return -1 };
const back = i => { for (; i >= 0; i--) if (playable(i)) return i; return -1 };
function buildRuns(start) {
  const items = []; let gap = false;
  M.sections.slice(start).forEach((s, k) => {
    const si = start + k;
    if (skipped(s)) return;
    if (s.kind === 'text' || s.kind === 'read' || s.kind === 'sit') { if (s.kind !== 'text' && items.length) gap = true; return }
    const g = gap; gap = false;
    if (s.kind === 'prayer') { items.push({ si, f: s.file, from: s.start, to: s.end, T: s.timing, gap: g }); return }
    const K = s.cuts.length, N = countOf(s);
    for (let n = 1; n <= N; n++) {
      const rec = K === 1 ? 0 : n === N ? K - 1 : (n - 1) % (K - 1);
      let from = s.cuts[rec];
      if (rec === 0 && n > 1) from = s.loopStart;
      if (rec === 0 && n === 1 && k === 0 && s.loopStart > s.cuts[0]) from = Math.max(s.cuts[0], s.loopStart - 0.3);
      items.push({ si, f: s.file, from, to: rec === K - 1 ? s.end : s.cuts[rec + 1], n, N, rec, T: s.timing[rec], gap: g && n === 1 });
    }
  });
  const runs = [];
  for (const it of items) {
    const r = runs[runs.length - 1];
    if (r && !it.gap && r.f === it.f && Math.abs(r.to - it.from) < 1e-3) { r.to = it.to; r.items.push(it) } else runs.push({ f: it.f, from: it.from, to: it.to, items: [it], gap: it.gap });
  }
  return runs;
}
// ---------- playback engine ----------
// Normal mode: the whole plan (all sections, current counts) is rendered offline into one audio
// file and played by an <audio> element, so it keeps playing with the screen locked and shows
// lock-screen controls. Very long plans (> 45 min) fall back to live Web Audio scheduling.
const AUD = new Audio(); AUD.preload = 'auto'; AUD.setAttribute('playsinline', '');
// 打坐 bells play on their own element, so the ritual's rendered audio stays loaded in AUD (paused) during a sit
// and 迴向 can start from it at once: swapping AUD's source back made iOS wait for it to load again.
const SAUD = new Audio(); SAUD.preload = 'auto'; SAUD.setAttribute('playsinline', '');
const MAXMEDIA = 70 * 60, GAP = 0.8; // GAP: silence where the plan stops for a sit or a reading step
let marks = [], startPos = 0, cue = null, pendingResume = null, resumeSi = -1;
let mode = 'media', media = null, renderJob = null, wl = null, lastMeta = '', liveRate = 1;
// playback speed: the <audio> element keeps the pitch (preservesPitch) and its clock is recording time,
// so captions, counts and loops follow it unchanged. Live Web Audio mode runs on real time instead:
// its timeline is laid out at liveRate (sources play faster/slower there, which also shifts pitch).
function applyRate() {
  AUD.defaultPlaybackRate = AUD.playbackRate = G.prate;
  AUD.preservesPitch = AUD.webkitPreservesPitch = AUD.mozPreservesPitch = true;
}
const speed = () => mode === 'live' ? liveRate : 1; // recording seconds per timeline second
const planKey = () => PID + '|' + [...SKIP].sort() + '|' + JSON.stringify(Object.entries(G.counts[PID] || {}).filter(([k]) => !M.sections.some(s => s.id === k && s.kind === 'sit'))); // sit minutes don't change the audio
const now = () => mode === 'media' ? AUD.currentTime : ctx.currentTime;
function layout(runs, t0, rate = 1) { // start time of each run, with a short crossfade at the joins
  let t = t0; const out = [], tline = [];
  runs.forEach((r, k) => {
    if (r.gap && k) t += XF + GAP;
    const d = (r.to - r.from) / rate, last = k === runs.length - 1;
    out.push({ r, t, d, k, rate });
    for (const it of r.items) tline.push({ ...it, at: t + (it.from - r.from) / rate });
    t = t + d - (last ? 0 : XF);
  });
  return { list: out, tl: tline, end: t };
}
function place(ac, lay) {
  const made = [];
  for (const { r, t, d, k, rate } of lay.list) {
    const src = ac.createBufferSource(), g = ac.createGain(), end = t + d;
    src.buffer = bufs[r.f]; src.playbackRate.value = rate; src.connect(g).connect(ac.destination);
    g.gain.setValueAtTime(k ? 0 : 1, t); if (k) g.gain.linearRampToValueAtTime(1, t + XF);
    g.gain.setValueAtTime(1, end - XF); g.gain.linearRampToValueAtTime(0, end);
    src.start(t, Math.max(0, r.from)); src.stop(end); made.push(src);
  }
  return made;
}
function wav(buf) {
  const x = buf.getChannelData(0), n = x.length, v = new DataView(new ArrayBuffer(44 + n * 2)), rate = buf.sampleRate;
  const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)) };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0, o = 44; i < n; i++, o += 2) { const s = Math.max(-1, Math.min(1, x[i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true) }
  return new Blob([v], { type: 'audio/wav' });
}
function render() { // -> media for the current counts, or null when the plan is too long (live mode)
  const key = planKey();
  if (media && media.key === key) return Promise.resolve(media);
  if (renderJob && renderJob.key === key) return renderJob.p;
  const p = (async () => {
    const lay = layout(buildRuns(0), 0.05), total = lay.end + 0.3;
    if (!lay.list.length || total > MAXMEDIA) return null;
    const rate = total > 2400 ? 16000 : total > 900 ? (M.hd ? 32000 : 22050) : (M.hd ? 44100 : 32000), OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OAC(1, Math.ceil(total * rate), rate);
    place(oc, lay);
    const out = await oc.startRendering();
    if (planKey() !== key) return render();
    if (media) URL.revokeObjectURL(media.url);
    media = { key, url: URL.createObjectURL(wav(out)), tl: lay.tl, dur: total };
    return media;
  })();
  renderJob = { key, p }; p.finally(() => { if (renderJob && renderJob.p === p) renderJob = null });
  return p;
}
function seekAudio(t) {
  return new Promise(ok => {
    const set = () => { try { AUD.currentTime = t } catch (e) {} }, go = () => { set(); ok() };
    if (AUD.readyState >= 1) return go();
    AUD.addEventListener('loadedmetadata', go, { once: true });
    // some browsers (iOS) load a new source only once play() is called: don't wait for ever, seek when it arrives
    setTimeout(() => { if (AUD.readyState < 1) { AUD.removeEventListener('loadedmetadata', go); AUD.addEventListener('loadedmetadata', set, { once: true }); ok() } }, 1200);
  });
}
const SILENT = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQIAAAAAAA==';
async function wake(on) {
  if (!('wakeLock' in navigator)) return;
  if (on && G.awake && (state === 'play' || state === 'sit') && document.visibilityState === 'visible') {
    if (!wl) { try { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null }) } catch (e) {} }
  } else if (wl) { try { await wl.release() } catch (e) {} wl = null }
}
document.addEventListener('visibilitychange', () => { wake(true); if (state === 'sit') sitTick(); else if (document.visibilityState === 'visible' && state !== 'idle') frame() });
function cursor() {
  const t = now(); let cur = null;
  for (const e of tl) { if (e.at <= t + 0.02) cur = e; else break }
  return cur;
}
function meta(cur) { // lock screen / notification: section, count, practice
  if (!('mediaSession' in navigator) || !cur) return;
  const s = M.sections[cur.si], key = cur.si + ':' + (s.free ? 0 : cur.n || 0);
  if (key === lastMeta) return; lastMeta = key;
  const tc = x => G.script === 's' ? toS(x) : x;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: tc(s.label + (s.kind === 'chant' && !s.free ? `・${cur.n} / ${cur.N} 遍` : '')),
    artist: tc(s.group ? `${s.group}・${M.title}` : M.title), album: tc('蘭老師持誦'),
    artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  posState();
}
function posState() {
  if (mode !== 'media' || !('mediaSession' in navigator) || !navigator.mediaSession.setPositionState || !media) return;
  try { navigator.mediaSession.setPositionState({ duration: media.dur, position: Math.min(media.dur, AUD.currentTime), playbackRate: G.prate }) } catch (e) {}
}
function frame() {
  cancelAnimationFrame(raf);
  if (state === 'idle' || state === 'sit' || RDON) return;
  if (state === 'play' && checkMarks()) return;
  if (state === 'play' && now() >= tEnd - 0.02) { finish(); return }
  const cur = cursor(); meta(cur);
  if (cur && document.visibilityState === 'visible') {
    const s = M.sections[cur.si], tb = cur.from + (now() - cur.at) * speed();
    $('sec').textContent = s.group ? `${s.group}・${s.label}` : s.label;
    markCur(cur.si);
    if (s.kind === 'chant' && !s.free) {
      $('rec').textContent = `${cur.n} / ${cur.N}`;
      $('cnt').textContent = cur.n; $('of').textContent = `/ ${cur.N} 遍`;
      beads(cur.n, cur.N);
      paint(s, cur.T, tb, cur.to, s.id + ':' + cur.n);
    } else {
      const pos = M.order.indexOf(cur.si) + 1;
      $('rec').textContent = s.free ? '盡力念誦' : ''; $('cnt').textContent = pos; $('of').textContent = `/ ${M.order.length} 段`;
      beads(pos, M.order.length);
      if (s.free) still(s); else paint(s, cur.T, tb, s.end, s.id);
    }
    // free: one steady bar over the whole section instead of one sweep per repetition
    const p0 = s.free ? s.start : cur.from, p1 = s.free ? s.end : cur.to;
    $('bar').style.width = Math.min(100, Math.max(0, (tb - p0) / (p1 - p0) * 100)).toFixed(1) + '%';
  }
  raf = requestAnimationFrame(frame);
}
AUD.addEventListener('timeupdate', () => { if (state === 'play' && mode === 'media') { if (checkMarks()) return; meta(cursor()); if (document.visibilityState !== 'visible' && AUD.currentTime >= tEnd - 0.05) finish() } });
AUD.addEventListener('ended', () => { if (state === 'play' && mode === 'media') finish() });
SAUD.addEventListener('timeupdate', () => { if (state === 'sit') sitTick() });
SAUD.addEventListener('ended', () => { if (state === 'sit') sitAudioEnded() });
AUD.addEventListener('pause', () => { if (state === 'play' && mode === 'media' && !AUD.ended && !switching) { state = 'pause'; setBtns(); wake(false) } });
AUD.addEventListener('play', () => { if (state === 'pause' && mode === 'media') { state = 'play'; setBtns(); wake(true); frame() } });
let switching = false, unlocked = false, sunlocked = false;
// a reading step inside a ritual: pause there and offer to open the reading
function checkMarks() {
  const t = now(), m = marks.find(m => m.t > startPos + 0.05 && t >= m.t - 0.05 && !m.done);
  if (!m) return false;
  m.done = true; if (m.sit) startSit(m.si); else { go(); showCue(m) } return true;
}
// A reading step (or a short instruction) opens right inside the caption card, so full screen stays on:
// its text scrolls there, a mantra with × N gets a tap counter, and ▶ 繼續播放 (or the main ▶) goes on.
// 引導閱讀 › still opens the full reader for guided reading.
let RDON = false;
async function readSecs(pid) {
  const [base, rng] = pid.split('~'), m = await (await fetch(`data/${base}/manifest.json`)).json();
  let secs = m.sections; if (rng) { const [a, b] = rng.split('-').map(Number); secs = secs.slice(a, b + 1) }
  return secs.filter(x => !x.file && x.text);
}
async function showCue(m) {
  cue = m; RDON = true; const s = M.sections[m.si], card = $('cap').closest('.card');
  cancelAnimationFrame(raf); $('readcue').hidden = true;
  card.classList.add('rdg'); $('win').hidden = false; $('art').hidden = true; card.classList.remove('split');
  $('sec').textContent = M.text ? s.label : '📖 ' + s.label; $('rec').textContent = M.text && s.count > 1 ? `× ${s.count}` : ''; $('bar').style.width = '0';
  const cap = $('cap'); cap.classList.remove('still'); cap.style.transform = 'none'; cap.innerHTML = ''; lastKey = '';
  let secs = s.notes ? [{ label: '', text: s.text, kind: 'note' }] : null;
  if (!secs) try { secs = await readSecs(s.pid) } catch (e) { secs = [{ label: '', text: s.text || '' }] }
  if (cue !== m || !RDON) return;
  const one = secs.length === 1 && (!secs[0].label || secs[0].label === s.label);
  const head = x => one && !(x.count > 1 && !M.text) ? '' : null;
  cap.innerHTML = secs.map((x, k) => `<div class="rds">${head(x) ?? `<h4>${esc(x.label || s.label)}${x.count > 1 ? ` <small>× ${x.count}</small>` : ''}</h4>`}${x.text.split('\n').filter(l => l.trim()).map(l => fig(l) || (isVerse(x.kind, l) ? `<p class="v">${vhtml(l, esc)}</p>` : `<p>${tokHtml(l, esc)}</p>`)).join('')}${x.count > 1 ? `<button class="tally" data-rt="${k}" data-n="${x.count}">計數 <span>0</span> / ${x.count}</button>` : ''}</div>`).join('')
    + `<div class="rdend"><button class="main" id="rdgo">${!M.text ? '▶ 繼續播放' : fwd(m.si + 1) < 0 ? '✓ 圓滿' : '▶ 下一段'}</button>${s.notes ? '' : '<button class="link" id="rdopen">引導閱讀 ›</button>'}</div>`;
  $('win').scrollTop = 0; fitV(cap);
}
function exitRead() {
  if (!RDON) return; RDON = false;
  const card = $('cap').closest('.card'); card.classList.remove('rdg'); $('win').scrollTop = 0; $('cap').innerHTML = ''; lastKey = '';
  setArt(artPid || PID);
}
function openRead(si) {
  const s = M.sections[si];
  try { sessionStorage.setItem('paw:ret', JSON.stringify({ seq: PID, si, title: M.title })) } catch (e) {}
  location.hash = s.pid;
}
function stopAll() {
  switching = true; AUD.pause(); switching = false;
  for (const n of nodes) { try { n.stop() } catch (e) {} } nodes = [];
  cancelAnimationFrame(raf); if (ctx && ctx.state === 'running') ctx.suspend();
  clearSit(); wake(false);
}
function idleView() {
  exitRead();
  const s = M.sections[M.order[0]] || { label: '尚無內容', text: '' };
  $('sec').textContent = s.group ? `${s.group}・${s.label}` : s.label; $('rec').textContent = ''; $('cnt').textContent = '—'; $('of').textContent = '準備'; $('bar').style.width = '0';
  lastKey = ''; setArt(s.kind === 'sit' ? SITART : s.pid || PID); $('cap').innerHTML = capHTML(s.text, s.kind); $('cap').style.transform = 'translateY(0)'; beads(0, Math.max(1, M.order.length));
  markCur(-1);
  setBtns();
}
let prepping = false;
// ---------- 打坐 (sit) ----------
// A sit is timed (count = minutes: a bell at the start, three at the end) or open (count 0: a bell at the start,
// then elapsed time until the person taps 結束打坐). Time always comes from the wall clock (Date.now), never from
// counting ticks, so a sleeping page or a locked screen can't make it wrong. The sound plays on the same <audio>
// element as the recordings: a timed sit is ONE mp3 built here, bell1 + silent frames up to the chosen time + bell3,
// so the end bell rings on time with the screen locked (iOS keeps an audio element playing; timers it may stop).
// An open sit plays bell1, then loops a minute of silence, which keeps the app alive and on the lock screen.
// If the audio was stopped (a phone call, …), the wall clock rings bell3 as soon as the page runs again.
let S = null, sitT = 0, SND = null, SNDV = null, lastSit = null; // lastSit: seconds sat, shown under 圓滿
const SFR = 576 / 22050; // one MPEG-2 Layer III frame (sounds/*.mp3 are 22.05 kHz mono; tools/make_bell.py)
const loadSnd = () => SND || (SND = Promise.all(['bell1', 'bell3', 'silence'].map(n => fetch(`sounds/${n}.mp3`).then(r => { if (!r.ok) throw new Error(n); return r.arrayBuffer() })))
  .then(([b1, b3, z]) => (SNDV = { b1: new Uint8Array(b1), b3: new Uint8Array(b3), z: new Uint8Array(z), n1: mp3Frames(new Uint8Array(b1)) })).catch(e => { SND = null; throw e }));
function mp3Frames(b) { // frame count of an MPEG-2 Layer III stream (no ID3 or Xing header)
  const BR = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]; let n = 0;
  for (let i = 0; i + 4 <= b.length; n++) i += 72 * BR[b[i + 2] >> 4] * 1000 / 22050 + (b[i + 2] >> 1 & 1) | 0;
  return n;
}
const silence = k => { const z = SNDV.z, out = new Uint8Array(z.length * k); for (let i = 0; i < k; i++) out.set(z, i * z.length); return out };
const mp3Url = parts => URL.createObjectURL(new Blob(parts, { type: 'audio/mpeg' }));
const sitEl = () => Math.max(0, (Date.now() - S.at) / 1000);
function sitPlay(url, loop) {
  if (S.url && S.url !== url) URL.revokeObjectURL(S.url);
  S.url = url; SAUD.loop = !!loop; SAUD.src = url;
  return SAUD.play().catch(() => {});
}
function startSit(si) {
  const s = M.sections[si], min = countOf(s);
  stopAll(); $('readcue').hidden = true; setFull(false);
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) {}
  state = 'sit'; S = { si, dur: min * 60, at: Date.now(), url: '', rung: false };
  markCur(si);
  setArt(SITART); $('cap').innerHTML = ''; $('cap').style.transform = 'translateY(0)'; lastKey = ''; lastSit = null;
  const begin = () => {
    if (!S || S.si !== si) return;
    // timed: the end bell starts exactly dur seconds after the start bell
    sitPlay(mp3Url(S.dur ? [SNDV.b1, silence(Math.max(0, Math.round(S.dur / SFR) - SNDV.n1)), SNDV.b3] : [SNDV.b1]));
    S.at = Date.now();
  };
  if (SNDV) begin(); else loadSnd().then(begin).catch(() => {}); // normally loaded with the player, so this stays inside the tap (iOS)
  sitT = setInterval(sitTick, 500);
  if ('mediaSession' in navigator) {
    const tc = x => G.script === 's' ? toS(x) : x; lastMeta = '';
    try { navigator.mediaSession.metadata = new MediaMetadata({ title: tc(`${s.label}・${min ? min + ' 分' : '不定時'}`), artist: tc(M.title), album: tc('蘭老師持誦'), artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] }) } catch (e) {}
    const h = { play: () => {}, pause: () => {}, previoustrack: prev, nexttrack: () => endSit(), seekto: null };
    for (const [k, f] of Object.entries(h)) { try { navigator.mediaSession.setActionHandler(k, f) } catch (e) {} }
    navigator.mediaSession.playbackState = 'playing';
  }
  setBtns(); wake(true); sitTick();
}
function sitTick() {
  if (state !== 'sit' || !S) return;
  const el = sitEl(), A = SAUD, mine = S.url && A.src === S.url;
  if (S.dur) {
    // audio stopped or behind the clock: ring the end bell now (once), and finish if even that can't play
    if (mine && A.ended) return endSit();
    if (!S.rung && el >= S.dur + 1.5 && !(mine && !A.paused && A.currentTime >= S.dur - 1)) { S.rung = el; sitPlay(mp3Url([SNDV ? SNDV.b3 : new Uint8Array()])) }
    else if (el < S.dur && mine && A.paused) A.play().catch(() => {});
    if (el >= (S.rung || S.dur) + 25) return endSit();
  }
  if (document.visibilityState !== 'visible') return;
  const s = M.sections[S.si], min = S.dur / 60;
  $('sec').textContent = s.label; $('rec').textContent = '';
  markCur(S.si);
  if (S.dur) {
    $('cnt').textContent = fmt(Math.ceil(Math.max(0, S.dur - el))); $('of').textContent = `/ ${min} 分`;
    beads(Math.min(min, Math.floor(el / 60)), min); $('bar').style.width = Math.min(100, el / S.dur * 100).toFixed(1) + '%';
  } else {
    $('cnt').textContent = fmt(Math.floor(el)); $('of').textContent = '已坐';
    beads(Math.min(60, Math.floor(el / 60)), 60); $('bar').style.width = '0';
  }
}
function sitAudioEnded() {
  if (!S) return;
  if (S.dur) return endSit(); // after the end bell
  if (!SNDV) return;
  sitPlay(mp3Url([silence(Math.round(60 / SFR))]), true); // open sit: keep quiet audio running
}
function endSit() {
  if (!S) return;
  const si = S.si, el = S.dur ? Math.min(sitEl(), S.dur) : sitEl(), n = fwd(si + 1);
  clearSit();
  lastSit = el;
  if (n >= 0) return playFrom(n);
  finish(true);
}
function clearSit() {
  if (!S) return;
  clearInterval(sitT); SAUD.loop = false; SAUD.pause();
  const u = S.url; S = null; if (u) setTimeout(() => URL.revokeObjectURL(u), 1000);
  if (state === 'sit') state = 'idle';
}
const hasAudio = () => !!M && (!Object.keys(M.files).length || !!Object.keys(bufs).length); // a practice with no recordings (打坐) is ready at once
function setBtns() {
  const ready = (state === 'sit' || hasAudio()) && !prepping;
  $('go').disabled = !ready;
  $('go').innerHTML = !ready ? $('go').innerHTML : M && M.text && RDON && cue ? (textLast() ? '✓ 圓滿' : '▶ 下一段') : state === 'sit' ? '■ 結束打坐' : state === 'play' ? '❚❚ 暫停' : state === 'pause' ? '▶ 繼續' : '▶ 開始';
  $('stop').disabled = state === 'idle'; $('prev').disabled = !ready; $('next').disabled = !ready;
  $('win').classList.toggle('tap', state === 'play' || state === 'pause'); $('cap').closest('.card').classList.toggle('paused', state === 'pause');
}
function finish(user) {
  const m = !user && marks.find(m => !m.done && m.t >= tEnd - 0.1); // the ritual ends with a reading step
  if (m) { m.done = true; if (m.sit) return startSit(m.si); stopAll(); state = 'idle'; setBtns(); showCue(m); return }
  $('readcue').hidden = true; exitRead(); stopAll(); state = 'idle'; setBtns(); $('sec').textContent = '圓滿'; $('rec').textContent = ''; $('bar').style.width = '100%'; $('cnt').textContent = '圓滿'; $('of').textContent = lastSit != null ? `已坐 ${fmt(lastSit)}` : ''; beads(1, 1); markCur(-1); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none' }
function curSection() { return state === 'idle' || !tl.length ? -1 : (cursor() || tl[0]) }
async function playFrom(si, offset) {
  if (M && M.text) return textStep(si);
  if (!hasAudio()) return;
  $('readcue').hidden = true; exitRead();
  // unlock the audio element inside the tap (iOS), before anything async
  if (!unlocked) { if (!AUD.src) AUD.src = SILENT; AUD.play().then(() => { unlocked = true }).catch(() => {}) }
  if (!sunlocked && !S) { SAUD.src = SILENT; SAUD.play().then(() => { sunlocked = true }).catch(() => {}) }
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  si = fwd(Math.max(0, si)); if (si < 0) return finish();
  if (M.sections[si].kind === 'sit') return startSit(si);
  stopAll();
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) {}
  let m = null;
  if (!media || media.key !== planKey()) { prepping = true; $('go').textContent = '準備音訊…'; setBtns() }
  try { m = await render() } catch (e) { m = null }
  prepping = false;
  lastKey = ''; lastMeta = '';
  if (m) {
    mode = 'media'; tl = m.tl; tEnd = m.dur;
    if (AUD.src !== m.url) AUD.src = m.url;
    applyRate();
    const e = tl.find(x => x.si === si);
    await seekAudio(offset != null ? offset : e ? e.at : 0);
    state = 'play';
    try { await AUD.play() } catch (err) { state = 'pause' }
  } else {
    mode = 'live';
    await ctx.resume();
    liveRate = G.prate; const lay = layout(buildRuns(si), ctx.currentTime + 0.15, liveRate);
    nodes = place(ctx, lay); tl = lay.tl; tEnd = lay.end; state = 'play';
  }
  // stops for reading steps and sits: at the start of the silence (GAP) the plan leaves before the next section
  marks = M.sections.map((s, i) => (s.kind === 'read' || s.kind === 'sit') && !skipped(s) ? { si: i, sit: s.kind === 'sit', t: (e => e ? e.at - (e.gap ? GAP - 0.1 : 0) : tEnd)(tl.find(e => e.si > i)) } : null).filter(Boolean);
  startPos = now();
  setBtns(); wake(true); frame(); posState();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = state === 'play' ? 'playing' : 'paused';
    const h = { play: () => { if (state === 'pause') go() }, pause: () => { if (state === 'play') go() }, previoustrack: prev, nexttrack: next,
      seekto: d => { if (mode === 'media' && state !== 'idle') { AUD.currentTime = d.seekTime; posState(); frame() } } };
    for (const [k, f] of Object.entries(h)) { try { navigator.mediaSession.setActionHandler(k, f) } catch (e) {} }
  }
}
// a text-only practice in the caption card: one section per step, ▶ / ⏭ go on, ⏮ goes back
function textStep(si) {
  si = fwd(Math.max(0, si)); if (si < 0) return finish(true);
  stopAll(); state = 'idle'; exitRead();
  const pos = M.order.indexOf(si) + 1;
  showCue({ si, done: true }); markCur(si);
  $('cnt').textContent = pos; $('of').textContent = `/ ${M.order.length} 段`; beads(pos, M.order.length);
  setBtns();
}
const textLast = () => !!(cue && fwd(cue.si + 1) < 0);
async function go() {
  if (state === 'sit') return endSit();
  if (M && M.text) { const r = resumeSi; resumeSi = -1; return RDON && cue ? (textLast() ? finish(true) : textStep(cue.si + 1)) : textStep(r >= 0 ? r : M.order[0] ?? 0) }
  if (state === 'idle') { const r = resumeSi; resumeSi = -1; if (r < 0) lastSit = null; return playFrom(r >= 0 ? r : M.order[0] ?? 0) }
  if (state === 'play') {
    state = 'pause';
    if (mode === 'media') { switching = true; AUD.pause(); switching = false } else await ctx.suspend();
    wake(false);
  } else {
    state = 'play'; $('readcue').hidden = true; exitRead();
    if (mode === 'media') { if (media && media.key !== planKey()) return replan(); AUD.play().catch(() => { state = 'pause'; setBtns() }) } else await ctx.resume();
    wake(true); frame();
  }
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = state === 'play' ? 'playing' : 'paused';
  posState(); setBtns();
}
// counts changed during playback: re-render and continue at the same place
async function replan() {
  const was = state;
  const m = await render(); if (!m || state === 'idle') return;
  const c = cursor(); if (!c) return playFrom(M.order[0] ?? 0);
  const off = now() - c.at;
  const e = m.tl.find(x => x.si === c.si && (x.n || 0) === (c.n || 0)) || m.tl.find(x => x.si === c.si);
  await playFrom(c.si, e ? e.at + Math.max(0, off) : undefined);
  if (was === 'pause') go();
}
let replanT = 0;
function countsChanged() {
  if (state !== 'play' || mode !== 'media') { render().catch(() => {}); return }
  clearTimeout(replanT); replanT = setTimeout(replan, 700);
}
function prev() {
  if (M && M.text) { if (!(RDON && cue)) return textStep(0); const p = back(cue.si - 1); return textStep(p < 0 ? cue.si : p) }
  if (state === 'sit') { const p = back(S.si - 1); return p >= 0 ? playFrom(p) : startSit(S.si) }
  const c = curSection();
  if (c === -1) return playFrom(0);
  // within the first 3 s of a section: go to the previous one; otherwise restart this one
  const first = tl.find(e => e.si === c.si);
  playFrom(now() - first.at < 3 ? Math.max(0, back(c.si - 1)) : c.si);
}
function next() {
  if (M && M.text) return RDON && cue ? (textLast() ? finish(true) : textStep(cue.si + 1)) : textStep(M.order[1] ?? 0);
  if (state === 'sit') return endSit();
  const c = curSection();
  if (c === -1) return playFrom(M.order[1] ?? 0);
  const n = fwd(c.si + 1);
  if (n < 0) return finish();
  playFrom(n);
}
function ui() {
  outline();
  const pr = +G.prate.toFixed(2), pl = pr === 1 ? '常速' : pr + ' 倍速';
  $('prate').textContent = pl; $('pspd').classList.toggle('on', pr !== 1); $('prate').setAttribute('aria-label', `播放速度：${pl}，點一下回到常速`);
  $('slower').disabled = pr <= PMIN; $('faster').disabled = pr >= PMAX;
  $('awake').setAttribute('aria-pressed', String(G.awake)); $('awake').hidden = !('wakeLock' in navigator);
  $('hd').hidden = !!self.BUNDLED || !(M && M.hasHd); $('hd').setAttribute('aria-pressed', String(!!(M && M.hd))); $('hd').dataset.tip = M && M.hd ? '高清音質' : '標準音質';
  const f = isFav(PID); $('pstar').textContent = f ? '★' : '☆'; $('pstar').setAttribute('aria-pressed', String(f));
  $('pstar').setAttribute('aria-label', f ? '從常用移除' : '加入常用'); $('pstar').dataset.tip = f ? '已在常用' : '加入常用';
  saveG();
}
async function fetchBuf(url, tag = '') {
  const res = await fetch(url), total = +res.headers.get('content-length') || 0;
  if (!res.body) return res.arrayBuffer();
  const rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('go').textContent = (total ? `載入中 ${Math.round(got / total * 100)}%` : `載入中 ${(got / 1e6).toFixed(1)} MB`) + (tag ? `・${tag}` : '') }
  return new Blob(parts).arrayBuffer();
}
async function practiceManifest(id, k, hd) { // k: ritual item key (prefixes ids so two items never clash); hd: use the HD recordings
  const m = await (await fetch(`data/${id}/manifest.json`)).json(), files = {};
  m.hasHd = !!m.hd;
  for (const [fk, f] of Object.entries(m.files || {})) files[(k ? k + ':' : '') + fk] = `data/${id}/${hd && m.hd && m.hd[fk] || f}`;
  m.sections = readBlocks(m.sections, id, !k && m.kind === 'text');
  m.sections = m.sections.map(s => k ? { ...s, id: k + '/' + s.id, file: s.file && k + ':' + s.file, group: m.title, gi: k, pid: s.pid || id } : { ...s, pid: s.pid || id });
  m.files = files; return m;
}
// A practice can be only partly recorded: sections with no "file" are text only. Each run of them becomes one
// reading step ("<id>~<first>-<last>"): playback pauses there and the reader opens just those sections.
// A text-only practice opened on its own (each) gets one step per section, read one by one in the caption card.
function readBlocks(secs, id, each) {
  const out = [];
  secs.forEach((s, i) => {
    if (s.file || s.kind === 'sit') { out.push(s); return }
    const b = out[out.length - 1];
    if (!each && b && b.kind === 'read' && b.b === i - 1) { b.b = i; b.pid = `${id}~${b.a}-${i}`; if (!b.label.split('・').includes(s.label)) b.label += '・' + s.label; b.notes = b.notes && s.kind === 'note'; b.text += '\n' + s.text; return }
    out.push({ id: 'r' + i, kind: 'read', label: s.label, a: i, b: i, pid: `${id}~${i}-${i}`, notes: s.kind === 'note', text: s.text, count: s.count });
  });
  return out;
}
async function seqManifest(id, hd) {
  const q = seqById(id); if (!q) throw new Error('找不到這個儀軌');
  const sections = [], files = {}; let hasHd = false;
  for (const it of q.items) {
    if (it.t) { sections.push({ id: it.k, kind: 'text', label: it.t, gi: it.k }); continue }
    const lp = LIST.find(p => p.id === it.p); if (!lp) continue;
    if (lp.kind === 'text') { sections.push({ id: it.k, kind: 'read', label: lp.title, pid: lp.id, gi: it.k }); continue }
    const m = await practiceManifest(it.p, it.k, hd); hasHd = hasHd || m.hasHd;
    Object.assign(files, m.files); sections.push(...m.sections);
  }
  return { id: 'seq:' + id, title: q.title, subtitle: q.subtitle || seqInfo(q), files, sections, seq: q, hasHd };
}
async function getCtx(rate) { // long rituals decode at a lower rate to keep memory modest on phones
  if (ctx && (ctx.sampleRate === rate || !rate)) return ctx;
  if (ctx) { try { await ctx.close() } catch (e) {} }
  const AC = window.AudioContext || window.webkitAudioContext;
  try { ctx = rate ? new AC({ sampleRate: rate }) : new AC() } catch (e) { ctx = new AC() }
  return ctx;
}
// ---------- 咒語說明 (notes.json): collapsible background notes under a practice ----------
let NOTES = null;
const loadNotes = () => NOTES || (NOTES = fetch('notes.json').then(r => r.json()).catch(() => { NOTES = null; return null }));
async function showNotes(el, pids) {
  el.hidden = true; el.innerHTML = ''; el.open = false;
  const N = await loadNotes(); if (!N) return;
  const keys = [...new Set(pids.flatMap(p => N.practices[p] || []))].filter(k => N.notes[k]);
  if (!keys.length) return;
  const ps = a => (a || []).map(t => `<p>${esc(t)}</p>`).join('');
  const qs = a => (a || []).map(q => `<blockquote${q.para ? ' class="para"' : ''}><p>${esc(q.text)}</p><cite>—— ${esc(q.src)}</cite></blockquote>`).join('');
  const part = (h, body) => body ? `<h4>${h}</h4>${body}` : '';
  el.innerHTML = `<summary>咒語說明 <small>宣說因緣・持咒方式・功能・經典原文</small></summary><div class="nb">` + keys.map(k => { const n = N.notes[k];
    return `<details class="note"${keys.length === 1 ? ' open' : ''}><summary>${esc(n.title)}</summary><div>${n.mantra ? `<p class="nm">${esc(n.mantra)}</p>` : ''}`
      + part('宣說因緣', ps(n.origin)) + part('持咒方式', ps(n.method)) + part('功能', ps(n.benefits)) + part('經典原文', qs(n.sutra)) + part('祖師・上師開示', qs(n.masters)) + '</div></details>';
  }).join('') + `<p class="nabout">${esc(N.about || '')}</p></div>`;
  el.hidden = false;
}
async function player(id) {
  stopAll(); state = 'idle'; resumeSi = -1; cue = null; $('readcue').hidden = true; RDON = false; $('cap').closest('.card').classList.remove('rdg');
  for (const sec of ['home', 'editor', 'reader', 'about', 'settings']) $(sec).hidden = true; rstop();
  $('player').hidden = false; $('back').hidden = false; document.querySelector('main').classList.remove('tabsOn'); window.scrollTo(0, 0);
  bufs = {}; $('go').disabled = true; $('go').textContent = '載入中…'; $('stop').disabled = true; $('prev').disabled = true; $('next').disabled = true;
  PID = id; lastSit = null; if (media) { URL.revokeObjectURL(media.url); media = null } AUD.removeAttribute('src'); AUD.load(); mode = 'media';
  const isSeq = id.startsWith('seq:');
  if (isSeq) await loadList(); else loadList().catch(() => {});
  const hd = useHd(id);
  M = isSeq ? await seqManifest(id.slice(4), hd) : await practiceManifest(id, '', hd); M.hd = hd; M.text = !isSeq && M.kind === 'text';
  loadSkip(); curSi = -1; try { OPEN = new Set(JSON.parse(sessionStorage.getItem('paw:skip:open:' + PID) || '[]')) } catch (e) { OPEN = new Set() }
  M.order = M.sections.map((s, i) => i).filter(i => playable(i));
  pruneToManifest();
  $('ptitle').textContent = M.title; $('psub').textContent = M.subtitle || ''; document.title = M.title;
  $('pedit').hidden = !isSeq; $('pview').hidden = !M.text;
  if (isSeq) { const own = M.seq.id.startsWith('u'); $('pedit').textContent = own ? '編輯' : '複製並編輯'; $('pedit').dataset.tip = own ? '編輯這個儀軌' : '內建儀軌不能直接修改，複製一份成為我的儀軌' }
  ui(); idleView();
  // back from a reading step (完成, ← 返回 or the browser's back): show that step in 順序 and get ready to go on after it
  let ret = null; try { ret = JSON.parse(sessionStorage.getItem('paw:ret') || 'null') } catch (e) {}
  if (ret && ret.seq === id) {
    try { sessionStorage.removeItem('paw:ret') } catch (e) {}
    pendingResume = { seq: id, si: ret.si };
    { const rs = M.sections[ret.si]; if (rs && rs.group && !OPEN.has(String(rs.gi))) { OPEN.add(String(rs.gi)); outline() } }
    const row = $('outline').querySelector(`[data-read="${ret.si}"]`);
    if (row) requestAnimationFrame(() => row.closest('li').scrollIntoView({ block: 'center' }));
  }
  showNotes($('pnotes'), isSeq ? M.seq.items.filter(it => it.p).map(it => it.p) : [id]);
  const total = M.sections.reduce((t, s) => t + (s.kind === 'text' || s.kind === 'read' || s.kind === 'sit' ? 0 : s.end - s.start), 0);
  if (M.sections.some(s => s.kind === 'sit')) loadSnd().catch(() => {});
  await getCtx(total > 2400 ? 16000 : total > 900 ? (hd ? 32000 : 24000) : 0);
  const paths = [...new Set(Object.values(M.files))], dec = {};
  for (const [n, path] of paths.entries()) {
    let ab;
    try { ab = await fetchBuf(path, paths.length > 1 ? `${n + 1}/${paths.length}` : '') }
    catch (e) { if (!hd || PID !== id) throw e; setHd(id, false); return player(id).then(() => { $('hd').dataset.tip = '無法下載高清音質'; tipFlash($('hd')) }) } // offline: back to the standard recordings
    if (PID !== id) return;
    dec[path] = await new Promise((ok, no) => ctx.decodeAudioData(ab, ok, no));
  }
  if (PID !== id) return;
  for (const [k, path] of Object.entries(M.files)) bufs[k] = dec[path];
  prepping = true; $('go').textContent = '準備音訊…'; setBtns();
  try { await render() } catch (e) {}
  if (PID !== id) return;
  prepping = false; setBtns();
  if (pendingResume && pendingResume.seq === id) { // back from a reading step: ready to go on from the next section
    const si = pendingResume.si; pendingResume = null; const nx = fwd(si + 1);
    if (nx >= 0) { resumeSi = nx; const s = M.sections[nx]; $('sec').textContent = `接著播放：${s.group ? s.group + '・' : ''}${s.label}`; $('go').textContent = '▶ 繼續'; markCur(nx) }
  }
  if (window.syncReady) syncReady(); // 共修: a follower catches up with the leader once the audio is ready
}
// ---------- 儀軌 editor ----------
let EID = '';
const editing = () => G.seqs.find(q => q.id === EID);
function newSeq(from) {
  const q = { id: 'u' + newKey(), title: from ? from.title + '（我的）' : `我的儀軌 ${G.seqs.length + 1}`, items: from ? from.items.filter(it => it.p).map(it => ({ k: newKey(), p: it.p })) : [] };
  G.seqs.push(q); saveG(); return q;
}
async function editor(id) {
  stopAll(); state = 'idle'; M = null;
  await loadList();
  $('home').hidden = true; $('player').hidden = true; $('reader').hidden = true; $('about').hidden = true; $('settings').hidden = true; $('editor').hidden = false; $('back').hidden = false; rstop();
  document.querySelector('main').classList.remove('tabsOn'); scrollTo(0, 0);
  EID = id; const q = editing();
  if (!q) { location.hash = ''; return }
  $('ename').value = q.title; $('edel').dataset.armed = ''; $('edel').textContent = '刪除';
  renderEditor(); document.title = '編輯：' + q.title;
}
// 加入練習 is grouped in the usual order of a ritual: opening (發心・懺悔), 聖號, 心咒 (佛, then 菩薩, 佛母, 上師), 修法, then 迴向.
// A practice not listed here falls into 心咒 or 修法 by its practices.json "cat", otherwise 其他 (before 迴向).
const ECATS = [
  ['發心・懺悔', ['siwuliang', 'chaodu-kaishi', 'chaodu-chanhui']],
  ['聖號', ['amituo', 'yaoshi-shenghao', 'dizang-shenghao']],
  ['心咒', ['dari', 'daguangming', 'yaoshi', 'jiefu-zhou', 'guanyin', 'liuzi-changdiao', 'wenshu', 'dizang', 'jingang-saduo', 'baisangai-xin', 'lvdumu', 'lianshi']],
  ['修法', ['dabai-sangai', 'molizhi', 'longwang', 'longwang-shizi', 'longwang-tancheng', 'weisang', 'lianshi-qiju', 'yanmo-zan', 'puxian', 'dazuo']],
  ['其他', []],
  ['迴向', ['dazuo-huixiang', 'qianchu-huixiang', 'chaodu-huixiang']]];
function ecats() {
  const at = id => { for (const [c, ids] of ECATS) { const i = ids.indexOf(id); if (i >= 0) return [c, i] } return null };
  const fb = p => p.cat === '咒語・聖號' ? '心咒' : p.cat === '修法' ? '修法' : '其他';
  return ECATS.map(([c]) => [c, LIST.filter(p => (at(p.id) || [fb(p)])[0] === c).sort((a, b) => ((at(a.id) || [, 999])[1]) - ((at(b.id) || [, 999])[1]))]).filter(([, ps]) => ps.length);
}
function renderEditor() {
  const q = editing(); if (!q) return;
  $('eitems').innerHTML = q.items.map((it, i) => { const p = LIST.find(x => x.id === it.p);
    return `<li class="pcw ei" data-k="${it.k}"><button class="grip" aria-label="拖動或用方向鍵調整順序">≡</button><span class="eno">${i + 1}</span><span class="et">${esc(p.title)}<small>${esc(p.subtitle)}</small></span><button class="star" data-rm="${it.k}" aria-label="移除「${esc(p.title)}」">✕</button></li>` }).join('');
  $('eempty').hidden = q.items.length > 0;
  $('eadd').innerHTML = ecats().map(([c, ps]) => `<h3>${esc(c)}</h3><div>${ps.map(p => `<button data-add="${p.id}">＋ ${esc(p.title)}</button>`).join('')}</div>`).join('');
}
$('ename').oninput = () => { const q = editing(); if (q) { q.title = $('ename').value.trim() || '我的儀軌'; saveG() } };
$('editor').addEventListener('click', e => {
  const q = editing(); if (!q) return;
  const add = e.target.closest('[data-add]'), rm = e.target.closest('[data-rm]');
  if (add) { q.items.push({ k: newKey(), p: add.dataset.add }); saveG(); renderEditor(); add.classList.add('ok'); setTimeout(() => add.classList.remove('ok'), 600) }
  if (rm) { q.items = q.items.filter(it => it.k !== rm.dataset.rm); saveG(); renderEditor() }
});
$('edone').onclick = () => { location.hash = 'seq:' + EID };
$('edel').onclick = () => {
  const b = $('edel');
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '再點一次確認刪除'; setTimeout(() => { b.dataset.armed = ''; b.textContent = '刪除' }, 4000); return }
  delSeq(EID); G.tab = 'seq'; saveG(); location.hash = '';
};
function delSeq(id) { G.seqs = G.seqs.filter(q => q.id !== id); G.favs = G.favs.filter(f => f !== 'seq:' + id); delete G.counts['seq:' + id]; saveG() }
$('newseq').onclick = () => { const q = newSeq(); location.hash = 'edit:' + q.id };
$('pedit').onclick = () => {
  const q = M && M.seq; if (!q) return;
  location.hash = 'edit:' + (q.id.startsWith('u') ? q.id : newSeq(q).id);
};

function page(id) {
  stopAll(); state = 'idle'; rstop(); PID = '';
  for (const sec of ['home', 'editor', 'player', 'reader', 'about', 'settings']) $(sec).hidden = sec !== id;
  $('back').hidden = false; document.querySelector('main').classList.remove('tabsOn'); scrollTo(0, 0);
  $('appver').textContent = self.APP_VERSION || ''; $('updmsg').textContent = '';
  $('awakeset').checked = G.awake; $('awsec').hidden = !('wakeLock' in navigator);
  $('autoupd').checked = autoUpd(); $('updsec').hidden = !!self.BUNDLED && !self.UPDATE_URL;
  document.title = id === 'about' ? '說明' : '設定';
  if (id === 'settings') clShow();
  return Promise.resolve();
}
async function openPractice(id) {
  if (id === 'about' || id === 'settings') return page(id);
  if (!id.startsWith('seq:')) { await loadList(); const p = LIST.find(x => x.id === id); if (id.includes('~') || (p && p.kind === 'text' && G.tview === 'read' && SY.role !== 'fol')) return reader(id) } // 共修 followers stay in the caption screen
  return player(id);
}
// ---------- reading practices (text only): guided reading + chant counter ----------
const R = { id: '', M: null, si: 0, li: 0, ci: 0, rep: 1, on: false, timer: 0, tally: {}, wl: null, cnt: 0, ret: null };
const rsecs = () => R.M ? R.M.sections : [];
function rspan(text, kind) {
  const cell = ch => ch === ' ' ? '<i></i>' : PUN.includes(ch) || /[「」（）！？]/.test(ch) ? `<b>${esc(ch)}</b>` : `<span>${esc(ch)}</span>`;
  return text.split('\n').map((l, li) => fig(l) || (isVerse(kind, l) ? `<p class="rl v" data-l="${li}">${vhtml(l, cell)}</p>` : `<p class="rl" data-l="${li}">` + tokHtml(l, cell) + '</p>')).join('');
}
function rrender() {
  $('rdoc').className = G.rmode;
  $('rdoc').innerHTML = rsecs().map((s, si) => {
    const n = s.count > 1 ? `<small>× ${s.count}</small>` : '';
    const tally = s.count > 1 ? `<button class="tally" data-t="${si}">計數 <span>0</span> / ${s.count}</button>` : '';
    return `<div class="rs ${s.kind}" data-s="${si}"><h3>${esc(s.label)} ${n}<span class="rep"></span></h3>${rspan(s.text, s.kind)}${tally}</div>`;
  }).join('');
  for (const [si, n] of Object.entries(R.tally)) rtally(+si, n);
  fitV($('rdoc'));
}
function rtally(si, n) {
  const b = $('rdoc').querySelector(`.tally[data-t="${si}"]`); if (!b) return;
  R.tally[si] = n; b.querySelector('span').textContent = n; b.classList.toggle('full', n >= rsecs()[si].count);
}
const rsecEl = si => $('rdoc').querySelector(`.rs[data-s="${si}"]`);
const rlines = si => { const e = rsecEl(si); return e ? [...e.querySelectorAll('.rl')] : [] };
function rmark() { // paint progress: everything before (si, li, ci) is done
  const doc = $('rdoc');
  doc.querySelectorAll('.rs.cur').forEach(e => e.classList.remove('cur'));
  doc.querySelectorAll('.rl.on').forEach(e => e.classList.remove('on'));
  doc.querySelectorAll('span.d').forEach(e => e.classList.remove('d'));
  const sec = rsecEl(R.si); if (!sec) return;
  sec.classList.add('cur');
  const s = rsecs()[R.si];
  sec.querySelector('.rep').textContent = s.count > 1 && (s.kind === 'prayer' || s.count < 7) ? `第 ${R.rep} / ${s.count} 遍` : '';
  const ls = rlines(R.si), l = ls[R.li]; if (!l) return;
  l.classList.add('on');
  for (let i = 0; i < R.li; i++) ls[i].querySelectorAll('span').forEach(e => e.classList.add('d'));
  [...l.querySelectorAll('span')].slice(0, R.ci).forEach(e => e.classList.add('d'));
}
function rscroll(el) {
  if (!el) return; const r = el.getBoundingClientRect(), h = innerHeight;
  if (r.top < h * 0.18 || r.bottom > h * 0.62) scrollBy({ top: r.top - h * 0.3, behavior: 'smooth' });
}
function rbtns() {
  const s = rsecs()[R.si], end = R.si >= rsecs().length;
  $('rgo').textContent = end ? '↺ 從頭開始' : R.on ? '❚❚ 暫停' : (R.si || R.li || R.ci || R.rep > 1) ? (s && s.kind === 'note' ? '▶ 繼續' : '▶ 繼續') : '▶ 開始';
  $('rprev').disabled = R.si <= 0; $('rnext').disabled = end;
}
async function rwake(on) {
  if (!('wakeLock' in navigator)) return;
  if (on && G.awake && document.visibilityState === 'visible') { if (!R.wl) { try { R.wl = await navigator.wakeLock.request('screen'); R.wl.addEventListener('release', () => { R.wl = null }) } catch (e) {} } }
  else if (R.wl) { try { await R.wl.release() } catch (e) {} R.wl = null }
}
document.addEventListener('visibilitychange', () => { if (R.on || !$('counter').hidden) rwake(true) });
function rstop() { clearTimeout(R.timer); R.on = false; $('counter').hidden = true; rwake(false) }
function rpause() { clearTimeout(R.timer); R.on = false; rwake(false); rbtns() }
function rplay() {
  if (R.si >= rsecs().length) { R.si = 0; R.li = 0; R.ci = 0; R.rep = 1; scrollTo({ top: 0, behavior: 'smooth' }) }
  R.on = true; rwake(true); rbtns();
  const s = rsecs()[R.si];
  if (s.kind === 'note' && R.paused === R.si) { R.paused = -1; rnextSec(); return } // a note was read: move on
  rstep();
}
function rstep() { // advance one character
  clearTimeout(R.timer); if (!R.on) return;
  const s = rsecs()[R.si];
  if (!s) { rdone(); return }
  if (s.kind === 'note') { // stop at notes (觀想, 提示) so the reader can take their time
    R.li = 0; R.ci = 0; rmark(); rscroll(rsecEl(R.si)); R.paused = R.si; rpause(); $('rgo').textContent = '▶ 繼續'; return;
  }
  if (s.kind === 'chant' && s.count >= 7 && !R.li && !R.ci) { rcounter(); return } // fewer than 7: just read it N times
  const ls = rlines(R.si), l = ls[R.li];
  if (!l) { rsecEnd(); return }
  const cs = [...l.querySelectorAll('span')];
  if (R.ci === 0) rscroll(l);
  if (R.ci >= cs.length) { R.li++; R.ci = 0; rmark(); R.timer = setTimeout(rstep, 60000 / G.rspeed * 2); return }
  R.ci++; rmark();
  const ch = cs[R.ci - 1], nx = ch.nextSibling, cps = G.rspeed / 60;
  let d = 1000 / cps * (ch.textContent.length > 1 ? 1.6 : 1); // a Latin syllable is one beat and a bit
  if (nx && nx.nodeName === 'B') d += 1000 / cps * 1.5; // pause at punctuation
  else if (nx && nx.nodeName === 'I') d += 1000 / cps * 0.5;
  R.timer = setTimeout(rstep, d);
}
function rsecEnd() {
  const s = rsecs()[R.si];
  if (s.kind !== 'note' && s.count > 1 && s.count < (s.kind === 'chant' ? 7 : Infinity) && R.rep < s.count) { R.rep++; R.li = 0; R.ci = 0; rmark(); R.timer = setTimeout(rstep, 900); return }
  rnextSec();
}
function rnextSec() { R.si++; R.li = 0; R.ci = 0; R.rep = 1; R.cnt = 0; rmark(); if (R.si >= rsecs().length) { rdone(); return } if (R.on) R.timer = setTimeout(rstep, 700); else rbtns() }
function rdone() {
  R.on = false; rwake(false); R.si = rsecs().length; rmark(); rbtns();
  if (R.ret) { $('rret').hidden = false; rscroll($('rret')) }
}
function rgoto(si, li) {
  clearTimeout(R.timer); $('counter').hidden = true;
  R.si = Math.max(0, Math.min(si, rsecs().length)); R.li = li || 0; R.ci = 0; R.rep = 1; R.cnt = 0; R.paused = -1; rmark();
  if (R.on) { rwake(true); rstep() } else { rscroll(rsecEl(R.si)); rbtns() }
}
// full-screen tap counter for "× N" chants
function rcounter() {
  const s = rsecs()[R.si]; clearTimeout(R.timer);
  rmark(); rscroll(rsecEl(R.si));
  $('ctlabel').textContent = s.label; $('cttext').textContent = s.text.replace(/\n/g, ' ');
  $('ctring').innerHTML = s.count <= 108 ? '<i></i>'.repeat(s.count) : '';
  $('counter').hidden = false; rwake(true); rcount(R.cnt);
}
function rcount(n) {
  const s = rsecs()[R.si]; R.cnt = Math.max(0, n);
  $('ctn').textContent = R.cnt; $('ctof').textContent = '/ ' + s.count;
  [...$('ctring').children].forEach((e, i) => e.classList.toggle('on', i < R.cnt));
  rtally(R.si, R.cnt);
  if (R.cnt >= s.count) { try { navigator.vibrate && navigator.vibrate([40, 60, 40]) } catch (e) {} R.timer = setTimeout(rcountDone, 700) }
}
function rcountDone() { $('counter').hidden = true; R.on = true; rnextSec() }
$('counter').addEventListener('pointerdown', e => {
  if (e.target.closest('button') || R.cnt >= rsecs()[R.si].count) return;
  e.preventDefault(); try { navigator.vibrate && navigator.vibrate(12) } catch (x) {}
  rcount(R.cnt + 1);
});
$('ctminus').onclick = () => { clearTimeout(R.timer); rcount(R.cnt - 1) };
$('ctskip').onclick = () => { clearTimeout(R.timer); rcountDone() };
$('ctpause').onclick = () => { clearTimeout(R.timer); $('counter').hidden = true; rpause() };
$('rgo').onclick = () => R.on ? rpause() : rplay();
$('rprev').onclick = () => rgoto(R.si - 1);
$('rnext').onclick = () => rgoto(R.si + 1);
$('rdoc').addEventListener('click', e => {
  const t = e.target.closest('.tally');
  if (t) { const si = +t.dataset.t, s = rsecs()[si], n = (R.tally[si] || 0) >= s.count ? 0 : (R.tally[si] || 0) + 1; try { navigator.vibrate && navigator.vibrate(12) } catch (x) {} rtally(si, n); return }
  if (G.rmode !== 'guide') return;
  const l = e.target.closest('.rl'), sec = e.target.closest('.rs'); if (!sec || e.target.closest('.vizd')) return;
  R.on = true; rgoto(+sec.dataset.s, l ? +l.dataset.l : 0);
});
function rmodeUI() {
  for (const b of $('rmode').children) b.setAttribute('aria-pressed', String(b.dataset.m === G.rmode));
  const g = G.rmode === 'guide';
  $('rdoc').className = G.rmode; $('rtrans').hidden = !g; $('rspdw').hidden = !g;
  $('rhint').textContent = g ? '依速度逐字上色並自動捲動；遇到「觀想」或提示會停下，少於 7 遍的咒會照遍數重複上色，7 遍以上會出現計數器（點螢幕任意處計數）。點任一行可從那裡開始。' : '自行捲動閱讀。需要持咒多遍的地方有計數按鈕，點一下加一遍。';
  $('rspeed').value = G.rspeed; $('rspd').textContent = G.rspeed + ' 字/分';
}
$('rmode').onclick = e => { const b = e.target.closest('button'); if (!b) return; G.rmode = b.dataset.m; saveG(); if (G.rmode !== 'guide') rpause(); rmodeUI(); if (G.rmode === 'guide') rmark() };
$('rspeed').oninput = () => { G.rspeed = +$('rspeed').value; $('rspd').textContent = G.rspeed + ' 字/分' };
$('rspeed').onchange = () => saveG();
function rstarUI() { const f = isFav(R.id); $('rstar').textContent = f ? '★' : '☆'; $('rstar').setAttribute('aria-pressed', String(f)); $('rstar').setAttribute('aria-label', f ? '從常用移除' : '加入常用'); $('rstar').dataset.tip = f ? '已在常用' : '加入常用' }
$('rstar').onclick = () => { toggleFav(R.id); rstarUI(); tipFlash($('rstar')) };
$('rretb').onclick = () => {
  if (R.ret) location.hash = R.ret.seq;
};
async function reader(id) {
  stopAll(); state = 'idle'; rstop();
  for (const sec of ['home', 'editor', 'player', 'about', 'settings']) $(sec).hidden = true;
  $('reader').hidden = false; $('back').hidden = false; document.querySelector('main').classList.remove('tabsOn'); scrollTo(0, 0);
  if (R.id !== id) { R.tally = {}; R.si = 0; R.li = 0; R.ci = 0; R.rep = 1; R.cnt = 0 }
  R.id = id; PID = '';
  const [base, rng] = id.split('~'), p = LIST.find(x => x.id === base) || {};
  R.M = await (await fetch(`data/${base}/manifest.json`)).json();
  if (rng) { const [a, b] = rng.split('-').map(Number); R.M.sections = R.M.sections.slice(a, b + 1).filter(s => !s.file); R.M.subtitle = '' }
  if (R.id !== id) return;
  try { R.ret = JSON.parse(sessionStorage.getItem('paw:ret') || 'null') } catch (e) { R.ret = null }
  $('rret').hidden = !R.ret; if (R.ret) $('rretb').textContent = `完成，回到「${R.ret.title}」›`;
  $('rtitle').textContent = R.M.title || p.title; $('rsub').textContent = R.M.subtitle || ''; document.title = R.M.title || p.title;
  showNotes($('rnotes'), [base]); $('rstar').hidden = !!rng; $('rview').hidden = !!rng || p.kind !== 'text';
  { const k = imgOf(id); $('rart').hidden = !k; if (k) { $('rart').innerHTML = `<img src="img/thangka/${k}-h.jpg" alt="">`; loadArt().then(A => { const n = (A[k] || {}).name; if (n && R.id === id) { $('rart').dataset.tip = n; $('rart').setAttribute('aria-label', n) } }) } }
  rstarUI(); rrender(); rmodeUI(); if (G.rmode === 'guide') rmark(); rbtns();
}
function route() {
  setFull(false); Counter.hide();
  const id = decodeURIComponent(location.hash.slice(1));
  if (id.startsWith('join=')) { window.SYNC_JOIN = id.slice(5).replace(/\D/g, ''); history.replaceState(null, '', location.pathname + location.search); setTimeout(() => window.syncPrompt && syncPrompt()); return home().catch(() => {}) } // 共修 link
  (id.startsWith('edit:') ? editor(id.slice(5)) : id ? openPractice(id) : home()).catch(e => { $('go').textContent = '載入失敗'; $('sec').textContent = String(e) });
}
$('infob').onclick = () => { location.hash = 'about' };
$('setb').onclick = () => { location.hash = 'settings' };
$('back').onclick = () => { location.hash = !$('editor').hidden ? 'seq:' + EID : !$('reader').hidden && R.ret ? R.ret.seq : '' };
// a text-only practice: the caption screen (one section per step) or the whole text to browse; the choice is remembered
const setTview = v => { G.tview = v; saveG(); route() };
$('pview').onclick = () => setTview('read');
$('rview').onclick = () => setTview('cap');
$('go').onclick = go;
$('prev').onclick = prev;
$('next').onclick = next;
$('stop').onclick = () => { stopAll(); state = 'idle'; idleView() };
$('outline').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.skip) { toggleSkip(b.dataset.skip); return }
  if (b.dataset.tog) { const k = b.dataset.tog; if (OPEN.has(k)) OPEN.delete(k); else OPEN.add(k); try { sessionStorage.setItem('paw:skip:open:' + PID, JSON.stringify([...OPEN])) } catch (e) {} outline(); return }
  if (b.dataset.read) { const si = +b.dataset.read; stopAll(); state = 'idle'; setBtns(); openRead(si); return }
  if (b.dataset.s) { playFrom(+b.dataset.s); scrollTo({ top: 0, behavior: 'smooth' }) }
  else if (b.dataset.p) setCount(b.dataset.c, +b.dataset.p);
};
$('outline').onchange = e => { const id = e.target.dataset.c; if (id) setCount(id, e.target.value) };
addEventListener('keydown', e => {
  if ($('player').hidden || e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); go() } else if (e.key === 'ArrowLeft') prev(); else if (e.key === 'ArrowRight') next(); else if (e.key === '<') setRate(G.prate - PSTEP); else if (e.key === '>') setRate(G.prate + PSTEP);
});
$('viewmode').onclick = e => {
  const v = e.target.dataset.v; if (!v) return;
  // wide screens: each button toggles its half; turning one off leaves the other on
  if (WIDE.matches) { const o = G.wview; G.wview = o === 'both' ? (v === 'cap' ? 'img' : 'cap') : o === v ? o : 'both' } else G.view = v;
  ui(); setArt(artPid || PID);
};
WIDE.addEventListener('change', () => { if (!$('player').hidden) setArt(artPid || PID) });
$('fsb').onclick = () => setFull(!document.body.classList.contains('full'));
// tap the captions to pause / resume while playing (⛶ sits outside them, in the label row)
$('win').onclick = () => {
  if (RDON || (state !== 'play' && state !== 'pause')) return;
  const t = $('tapi'); t.textContent = state === 'play' ? '❚❚' : '▶'; t.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => t.classList.remove('on')));
  go();
};
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false) });
addEventListener('resize', () => { if (document.body.classList.contains('full') || $('cap').closest('.card').classList.contains('split')) recenter() });
$('art').onclick = () => zoom($('art').dataset.k);
$('artpick').onclick = async () => {
  const A = await loadArt(), cur = sitImg();
  $('picks').innerHTML = SITIMGS.filter(k => A[k]).map(k => `<button data-k="${k}" aria-pressed="${k === cur}"><img src="img/thangka/${k}-h.jpg" alt=""><span>${esc(A[k].name || k)}</span></button>`).join('');
  $('pick').hidden = false;
};
$('pick').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { G.sitImg = b.dataset.k; saveG(); if (artPid === SITART) setArt(SITART) } $('pick').hidden = true };
$('rart').onclick = () => zoom(imgOf(R.id));
$('zoom').onclick = e => { if (!e.target.closest('a')) $('zoom').hidden = true };
document.addEventListener('click', e => {
  const b = e.target.closest('.viz'); if (!b) return; e.stopPropagation();
  $('zimg').src = `img/viz/${b.dataset.viz}.jpg`; $('zcap').textContent = ''; $('ztitle').hidden = true; $('zcred').textContent = ''; $('zlink').hidden = true; $('zoom').hidden = false;
}, true);
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!$('pick').hidden) $('pick').hidden = true; else if (!$('zoom').hidden) $('zoom').hidden = true; else setFull(false) });
// speed: ‹ › step by 0.05 (as YouTube's custom speed) from 0.5 to 2; the middle resets to 常速.
// The audio element changes at once; live mode restarts the section at the new speed once the taps settle.
let rateT = 0;
function setRate(v) {
  v = Math.max(PMIN, Math.min(PMAX, Math.round(v / PSTEP) * PSTEP));
  if (v === G.prate) return; G.prate = v; ui(); applyRate(); posState();
  clearTimeout(rateT);
  if (mode === 'live' && state !== 'idle') rateT = setTimeout(() => { const c = curSection(), was = state; if (c !== -1) playFrom(c.si).then(() => { if (was === 'pause') go() }) }, 700);
}
$('slower').onclick = () => setRate(G.prate - PSTEP);
$('faster').onclick = () => setRate(G.prate + PSTEP);
$('prate').onclick = () => setRate(1);
$('awakeset').onchange = () => { G.awake = $('awakeset').checked; saveG() };
$('awake').onclick = () => { G.awake = !G.awake; ui(); wake(G.awake); tipFlash($('awake')) };
// HD: per practice or ritual. The HD files download only when it is turned on (the service worker keeps them for offline use).
const useHd = id => !self.BUNDLED && G.hd.includes(id);
function setHd(id, on) { G.hd = G.hd.filter(x => x !== id); if (on) G.hd.push(id); saveG() }
$('hd').onclick = () => { if (!M) return; setHd(PID, !M.hd); player(PID).then(() => tipFlash($('hd'))) };
$('rcopen').onclick = () => { if (cue) openRead(cue.si) };
$('cap').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !RDON) return;
  e.stopPropagation(); // not a tap-to-pause
  if (b.id === 'rdgo') { const c = cue; exitRead(); if (c) resumeAfter(c.si) }
  else if (b.id === 'rdopen') { if (cue) { setFull(false); openRead(cue.si) } }
  else if (b.dataset.rt) { const sp = b.querySelector('span'), n = +sp.textContent + 1; sp.textContent = n; b.classList.toggle('full', n >= +b.dataset.n) }
});
$('rcskip').onclick = () => { $('readcue').hidden = true; if (cue) resumeAfter(cue.si) };
function resumeAfter(si) { if (fwd(si + 1) < 0) finish(); else playFrom(si + 1) }
$('pstar').onclick = () => { toggleFav(PID); ui(); tipFlash($('pstar')) };
// ↻ (always at the top right): a tap checks for a new version; once one is ready (red dot) a tap reloads into it
function updReady(tip) { const u = $('upd'); u.classList.add('ready'); u.dataset.tip = tip; u.setAttribute('aria-label', tip) }
$('upd').onclick = () => {
  if ($('upd').classList.contains('ready')) { if (self.BUNDLED) location.hash = 'settings'; else location.reload(); return }
  checkUpd(false);
};
for (const b of document.querySelectorAll('.lang button')) b.onclick = () => setScript(b.dataset.sc);
if (G.script === 's') setScript('s');
// ---------- 共修 (group practice): one leader's player drives everyone else's, in real time ----------
// The leader's device sends its player state to a small sync server (worker/, a Cloudflare Worker with one
// Durable Object per room) on every change, plus a heartbeat; followers play the same recording locally and
// follow it: same practice or ritual, skipped items, counts and speed, section and position, play and pause.
// Times are exchanged in the server's clock (measured from each device), so a late joiner lands in the right place.
// Set the server address here (or once with ?sync=<url> for testing).
const SYNC_DEFAULT = 'https://sutra-sync.lanchisong.workers.dev';
const SYNC_URL = (() => {
  const q = new URLSearchParams(location.search).get('sync');
  try { if (q != null) { if (q) localStorage.setItem('paw:syncurl', q); else localStorage.removeItem('paw:syncurl') } return (localStorage.getItem('paw:syncurl') || SYNC_DEFAULT).replace(/\/+$/, '') } catch (e) { return SYNC_DEFAULT }
})();
const SY = { role: '', room: '', token: '', ws: null, n: 0, off: 0, tsamp: [], last: null, lastPid: '', retry: 0, poll: 0, keep: 0, sent: null, saved: null, busy: false, again: false, opened: false, status: '' };
window.SYNCSEQ = null;
const srvNow = () => Date.now() + SY.off;
const syncStore = () => { try { if (SY.role) sessionStorage.setItem('paw:sync', JSON.stringify({ role: SY.role, room: SY.room, token: SY.token })); else sessionStorage.removeItem('paw:sync') } catch (e) {} };

// ----- connection -----
function syncConnect() {
  if (!SY.room) return;
  const u = new URL(SYNC_URL.replace(/^http/, 'ws') + '/room/' + SY.room);
  if (SY.role === 'lead') u.searchParams.set('lead', SY.token);
  let ws; try { ws = new WebSocket(u) } catch (e) { return syncRetry() }
  SY.ws = ws; SY.status = '連線中…'; syncUI();
  ws.onopen = () => {
    if (SY.ws !== ws) return;
    SY.retry = 0; SY.opened = true; SY.status = ''; SY.tsamp = [];
    for (let i = 0; i < 8; i++) setTimeout(() => syncSend({ t: 'time', c: Date.now() }), i * 250);
    clearInterval(SY.keep); let k = 0;
    SY.keep = setInterval(() => syncSend({ t: 'time', c: Date.now() }), 50e3); // also keeps the connection open
    if (SY.role === 'lead') { SY.sent = null; leadTick() }
    syncUI();
  };
  ws.onmessage = e => {
    if (SY.ws !== ws || e.data === 'pong') return;
    let d; try { d = JSON.parse(e.data) } catch (err) { return }
    if (d.t === 'time') { // keep the clock offset from the quickest of the last few round trips
      const t = Date.now(), rtt = t - d.c; SY.tsamp = [...SY.tsamp, { rtt, off: d.s + rtt / 2 - t }].slice(-12);
      SY.off = SY.tsamp.reduce((a, b) => b.rtt < a.rtt ? b : a).off; return;
    }
    if (d.t === 'n') { SY.n = d.n; syncUI(); return }
    if (d.t === 'end') { syncLeave('共修已結束'); if (state === 'play') go(); return }
    if (d.t === 'lead') { SY.status = d.on ? '' : '帶領者暫時離線'; syncUI(); return }
    if (d.t === 'st' && SY.role === 'fol') { SY.last = d; followLead() }
  };
  ws.onclose = e => {
    if (SY.ws !== ws) return;
    SY.ws = null; clearInterval(SY.keep);
    if (!SY.room) return;
    if (e.code === 4000) { const fol = SY.role === 'fol'; syncLeave('共修已結束'); if (fol && state === 'play') go(); return }
    if (e.code === 4001) return syncLeave('已在另一台裝置帶領');
    if (!SY.opened && SY.retry >= 2) return syncLeave(SY.role === 'fol' ? '找不到這個共修碼，或人數已滿' : '無法連線'); // a room that is gone or full refuses the connection
    syncRetry();
  };
}
function syncRetry() {
  SY.status = '重新連線中…'; syncUI();
  const ms = Math.min(30e3, 1000 * 2 ** SY.retry++);
  setTimeout(() => { if (SY.room && !SY.ws) syncConnect() }, ms);
}
function syncSend(o) { if (SY.ws && SY.ws.readyState === 1) SY.ws.send(JSON.stringify(o)) }
function syncLeave(msg) {
  const was = SY.role;
  if (SY.ws) { const ws = SY.ws; SY.ws = null; try { ws.close(1000) } catch (e) {} }
  clearInterval(SY.poll); clearInterval(SY.keep);
  if (was === 'fol') unfollow();
  Object.assign(SY, { role: '', room: '', token: '', n: 0, last: null, lastPid: '', retry: 0, sent: null, opened: false, status: '' });
  syncStore(); syncUI();
  if (msg) { $('syncmsg').textContent = msg; const b = $('syncb'); b.dataset.tip = msg; tipFlash(b) }
}

// ----- leader -----
async function syncLead() {
  const want = $('synccin').value.replace(/\D/g, '');
  if (want && want.length !== 4) { $('syncmsg').textContent = '房間號是 4 位數字'; return }
  $('syncmsg').textContent = ''; $('synclead').disabled = true;
  try {
    const r = await fetch(SYNC_URL + '/room' + (want ? '?code=' + want : ''), { method: 'POST' });
    if (!r.ok) throw new Error(r.status === 429 ? '請稍後再試' : '無法建立共修');
    const d = await r.json();
    Object.assign(SY, { role: 'lead', room: d.room, token: d.token, opened: false, retry: 0 });
    syncStore(); syncConnect(); leadStart();
    if (want && d.room !== want) $('syncmsg').textContent = `${want} 已有人使用，改用 ${d.room}`;
  } catch (e) { $('syncmsg').textContent = e.message && /[^\x00-\x7f]/.test(e.message) ? e.message : '無法連線' }
  $('synclead').disabled = false; syncUI();
}
function leadStart() { clearInterval(SY.poll); SY.poll = setInterval(leadTick, 250) }
function leadSnap() { // what the leader's player is doing now
  const o = { pid: '', st: 'idle', si: -1, n: 0, off: 0, cue: -1, rate: G.prate, skip: [], counts: {} };
  if ($('player').hidden || !M || !PID) return o;
  o.pid = PID; o.skip = [...SKIP].sort(); o.counts = G.counts[PID] || {};
  if (PID.startsWith('seq:u')) { const q = seqById(PID.slice(4)); if (q) o.seq = { title: q.title, items: q.items.map(it => it.p ? { k: it.k, p: it.p } : { k: it.k, t: it.t || '' }) } }
  if (RDON && cue) o.cue = cue.si;
  if (state === 'sit' && S) { o.st = 'sit'; o.si = S.si; o.off = sitEl() }
  else if (state === 'play' || state === 'pause') {
    const c = cursor() || tl[0];
    if (c) { o.st = state; o.si = c.si; o.n = c.n || 0; o.off = Math.max(0, (now() - c.at) * speed()) } // seconds of the recording
  } else if ($('cnt').textContent === '圓滿') o.st = 'done';
  return o;
}
function leadTick() {
  if (SY.role !== 'lead' || !SY.ws || SY.ws.readyState !== 1) return;
  const o = leadSnap(), sig = JSON.stringify([o.pid, o.st, o.si, o.cue, o.rate, o.skip, o.counts, o.seq]);
  const t = Date.now(), p = SY.sent, playing = o.st === 'play';
  // a seek shows as the player clock moving differently from the wall clock
  const clock = state === 'play' || state === 'pause' ? now() : 0;
  const jump = p && p.sig === sig && (o.st === 'play' || o.st === 'pause') && Math.abs(clock - (p.clock + (playing ? (t - p.t) / 1000 * (mode === 'media' ? G.prate : 1) : 0))) > 0.5;
  const again = p && p.re && p.re.length && t >= p.re[0];
  if (p && p.sig === sig && !jump && !again && t - p.t < (playing ? 5e3 : 20e3)) return;
  const re = again ? p.re.slice(1) : p && p.sig === sig && !jump ? [] : [t + 1000, t + 3000];
  SY.sent = { sig, t, clock, re };
  syncSend({ t: 'st', ...o, at: srvNow() });
}

// ----- follower -----
window.syncSaveView = g => { // what a follower stores: its own counts and speed, never the leader's
  if (SY.role !== 'fol' || !SY.saved) return g;
  const counts = { ...g.counts };
  for (const [pid, c] of Object.entries(SY.saved.counts)) { if (c === undefined) delete counts[pid]; else counts[pid] = c }
  return { ...g, counts, prate: SY.saved.prate };
};
function adopt(d) { // take the leader's counts, skipped items and speed (in memory only)
  if (!SY.saved) SY.saved = { counts: {}, prate: G.prate };
  if (!(d.pid in SY.saved.counts)) SY.saved.counts[d.pid] = G.counts[d.pid];
  let ch = false;
  if (JSON.stringify(G.counts[d.pid] || {}) !== JSON.stringify(d.counts)) { G.counts[d.pid] = { ...d.counts }; ch = true }
  if (JSON.stringify([...SKIP].sort()) !== JSON.stringify([...d.skip].sort())) { SKIP = new Set(d.skip); ch = true }
  if (ch) { M.order = M.sections.map((s, i) => i).filter(i => playable(i)); outline() }
  if (G.prate !== d.rate) { G.prate = d.rate; applyRate(); ui() }
}
function unfollow() {
  document.body.classList.remove('fol'); clearInterval(SY.ft);
  const sv = SY.saved; SY.saved = null; window.SYNCSEQ = null;
  if (!sv) return;
  for (const [pid, c] of Object.entries(sv.counts)) { if (c === undefined) delete G.counts[pid]; else G.counts[pid] = c }
  G.prate = sv.prate; saveG(); applyRate();
  if (M && !$('player').hidden) { loadSkip(); M.order = M.sections.map((s, i) => i).filter(i => playable(i)); ui(); if (state === 'pause' || state === 'play') countsChanged() }
}
window.syncReady = () => { if (SY.role === 'fol') followLead() };
// While both play, a follower checks its position 5 times a second against the leader's (extrapolated on the shared
// clock): more than 0.25 s off jumps there; a smaller gap is closed by playing up to 4% faster or slower (pitch kept),
// so the phones stay within a few hundredths of a second without audible jumps.
// iPhone/iPad: Safari reports the playing position in coarse steps and can go quiet after playback-rate changes or
// repeated jumps, so there the follower never changes the rate, waits for a steady reading (median of 5) and jumps
// only when more than 0.12 s off, at most every 3 s, aiming ahead by the delay it measured after its last jump.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || /[?&]ios\b/.test(location.search);
const FX = { hold: 0, samp: [], nudge: 0, bias: 0, seekAt: -1e9, measure: false };
AUD.addEventListener('playing', () => { FX.hold = performance.now() + 800; FX.samp = [] });
function folSeek(tt) {
  const to = Math.max(0, tt + FX.bias);
  AUD.currentTime = to; startPos = to; for (const mk of marks) mk.done = mk.t < to - 0.1;
  FX.seekAt = performance.now(); FX.hold = FX.seekAt + 1200; FX.samp = []; FX.measure = true;
  if (FX.nudge) { FX.nudge = 0; AUD.playbackRate = G.prate }
}
function folTick() {
  const d = SY.last, t = performance.now();
  if (SY.role !== 'fol' || SY.busy || !d || d.st !== 'play' || d.cue >= 0 || mode !== 'media' || RDON || !M || PID !== d.pid || $('player').hidden || !media || media.key !== planKey()) { FX.samp = []; return }
  if (state === 'pause' && t > FX.hold) { FX.hold = t + 1500; go(); return } // stopped on its own while the leader plays: start again
  if (state !== 'play' || AUD.seeking || t < FX.hold) return;
  const tt = tlAt(tl, d); if (tt == null) return;
  FX.samp = [...FX.samp, AUD.currentTime - tt].slice(-5); if (FX.samp.length < 5) return;
  const drift = [...FX.samp].sort((a, b) => a - b)[2], a = Math.abs(drift);
  if (FX.measure) { FX.measure = false; if (a < 1) FX.bias = Math.max(-0.2, Math.min(0.4, FX.bias - drift)) } // where the last jump really landed
  if (a > (IOS ? 0.12 : 0.25) && (t - FX.seekAt > 3000 || a > 1)) return folSeek(tt);
  if (IOS) return;
  if (!FX.nudge && a > 0.02) FX.nudge = 1; else if (FX.nudge && a < 0.006) FX.nudge = 0;
  const r = FX.nudge ? d.rate * (1 - Math.max(-0.04, Math.min(0.04, drift * 0.5))) : d.rate;
  if (Math.abs(AUD.playbackRate - r) > 0.002) AUD.playbackRate = r;
}
async function followLead() {
  if (SY.busy) { SY.again = true; return }
  const d = SY.last; if (SY.role !== 'fol' || !d) return;
  if (d.seq) window.SYNCSEQ = { id: d.pid.slice(4), title: d.seq.title, items: d.seq.items };
  if (!d.pid) return;
  if (d.pid !== SY.lastPid) { // the leader opened another practice: go there (a follower who stepped away stays away until then)
    SY.lastPid = d.pid;
    if (PID !== d.pid || $('player').hidden) { if (decodeURIComponent(location.hash.slice(1)) === d.pid) route(); else location.hash = d.pid; return }
  }
  if (PID !== d.pid || $('player').hidden || !M || prepping || !hasAudio()) return; // still loading: syncReady() calls back
  SY.busy = true;
  try { adopt(d); await follow(d) } catch (e) { console.warn('共修', e) }
  SY.busy = false;
  if (SY.again) { SY.again = false; followLead() }
}
// recording seconds into (si, n) where the leader is now
const leadOff = d => d.off + (d.st === 'play' ? Math.max(0, (srvNow() - d.at) / 1000) * d.rate : 0);
const tlAt = (list, d) => { const e = list.find(x => x.si === d.si && (x.n || 0) === d.n) || list.find(x => x.si === d.si); return e ? e.at + leadOff(d) / speed() : null };
async function follow(d) {
  if (d.cue >= 0) { // the leader is on a reading step: show it here too
    if (RDON && cue && cue.si === d.cue) return;
    if (M.text) return textStep(d.cue);
    if (state === 'play') await go();
    if (state === 'sit') { clearSit(); state = 'idle' }
    const m = marks.find(x => x.si === d.cue) || { si: d.cue, t: tEnd };
    m.done = true; setBtns(); return showCue(m);
  }
  if (d.st === 'idle') { if (state !== 'idle' || RDON) { stopAll(); state = 'idle'; idleView() } return }
  if (d.st === 'done') { if (state !== 'idle' || $('cnt').textContent !== '圓滿') finish(true); return }
  if (d.st === 'sit') { if (state !== 'sit' || !S || S.si !== d.si) startSit(d.si); return }
  if (!M.sections[d.si]) return;
  const live = mode === 'live', fresh = !live && (!media || media.key !== planKey());
  const t = !fresh ? tlAt(tl, d) : null;
  // this device just reached a reading step, a sit or the end on its own, a moment before the leader: let the leader catch up
  if (t != null && !fresh) {
    const ahead = mk => mk && mk.t - t < 1.5 && mk.t - t > -0.3;
    if (RDON && cue && ahead(cue)) return;
    if (state === 'sit' && S && ahead(marks.find(x => x.si === S.si))) return;
    if (state === 'idle' && $('cnt').textContent === '圓滿' && tEnd - t < 1.5) return;
  }
  if (state === 'idle' || state === 'sit' || RDON || fresh) {
    let m = null; if (!live) try { m = await render() } catch (e) {}
    if (m) await playFrom(d.si, tlAt(m.tl, d)); else await playFrom(d.si);
    if (d.st === 'pause' && state === 'play') await go();
    SY.again = true; return; // starting takes a moment: check the position once more
  }
  if (d.st === 'pause' && state === 'play') await go();
  const tt = tlAt(tl, d);
  if (tt != null) {
    const drift = now() - tt;
    if (!live && d.st === 'pause' && Math.abs(drift) > 0.03) { // while playing, folTick() keeps it aligned
      AUD.currentTime = Math.max(0, tt); startPos = tt;
      for (const mk of marks) mk.done = mk.t < tt - 0.1;
      lastKey = ''; frame();
    } else if (live && (cursor() || {}).si !== d.si) { await playFrom(d.si); if (d.st === 'pause') await go(); return }
  }
  if (d.st === 'play' && state === 'pause') await go();
}
async function syncJoin(code) {
  code = (code || '').replace(/\D/g, '');
  if (!/^\d{4}$/.test(code)) { $('syncmsg').textContent = '共修碼是 4 位數字'; return }
  // unlock both audio elements inside this tap (iOS): followers start playing without a tap of their own
  if (!unlocked) { if (!AUD.src) AUD.src = SILENT; AUD.play().then(() => { unlocked = true }).catch(() => {}) }
  if (!sunlocked && !S) { SAUD.src = SILENT; SAUD.play().then(() => { sunlocked = true }).catch(() => {}) }
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  if (SY.role) syncLeave();
  Object.assign(SY, { role: 'fol', room: code, opened: false, retry: 0 });
  document.body.classList.add('fol'); clearInterval(SY.ft); SY.ft = setInterval(folTick, 200);
  syncStore(); syncConnect(); syncUI(); $('syncp').hidden = true;
}

// ----- panel -----
const joinLink = () => location.origin + location.pathname + '#join=' + SY.room;
function syncUI() {
  const b = $('syncb'), on = !!SY.role;
  b.classList.toggle('on', on);
  b.setAttribute('aria-label', on ? `共修 ${SY.room}` : '共修');
  $('sync0').hidden = on; $('syncL').hidden = SY.role !== 'lead'; $('syncF').hidden = SY.role !== 'fol';
  if (SY.role === 'lead') {
    $('syncLc').textContent = SY.room; $('syncn').textContent = SY.status || `${SY.n} 人已加入`;
  }
  if (SY.role === 'fol') { $('syncFc').textContent = SY.room; $('syncFs').textContent = SY.status || '跟隨帶領者播放' }
}
window.syncPrompt = () => { // a join link: one tap to join (it also lets the audio play)
  const code = window.SYNC_JOIN; window.SYNC_JOIN = '';
  if (!code || SY.room === code) return;
  if (SY.role) syncLeave();
  $('synccin').value = code; $('syncmsg').textContent = ''; syncUI(); $('syncp').hidden = false; $('syncjoin').focus();
};
$('syncb').hidden = $('syncguide').hidden = !SYNC_URL || !!self.BUNDLED;
$('syncb').onclick = () => { $('syncmsg').textContent = ''; if (!SY.role) $('synccin').value = ''; syncUI(); $('syncp').hidden = false };
$('syncp').onclick = e => { if (e.target === $('syncp') || e.target.closest('#syncx')) $('syncp').hidden = true };
$('synclead').onclick = syncLead;
$('syncjoin').onclick = () => syncJoin($('synccin').value);
$('synccin').onkeydown = e => { if (e.key === 'Enter') syncJoin($('synccin').value) };
$('synccin').oninput = () => { $('synccin').value = $('synccin').value.replace(/\D/g, '').slice(0, 4) };
$('syncend').onclick = () => { syncSend({ t: 'end' }); syncLeave() };
$('syncleave').onclick = () => { syncLeave(); $('syncp').hidden = true };
$('syncshare').onclick = async () => {
  const url = joinLink();
  if (navigator.share) { try { await navigator.share({ title: '共修', url }) } catch (e) {} return }
  try { await navigator.clipboard.writeText(url); $('syncshare').dataset.tip = '已複製連結'; tipFlash($('syncshare')) } catch (e) {}
};
// a follower's own player controls are off: the leader drives (reading steps keep their tap counters)
const FOLBLOCK = '#go,#prev,#next,#stop,#outline button,#pspd button,#win,#rdgo,#rdopen,#rcskip,#rcopen';
document.addEventListener('click', e => {
  if (SY.role !== 'fol' || $('player').hidden || e.target.closest('.tally')) return;
  if (e.target.closest(FOLBLOCK)) { e.stopPropagation(); e.preventDefault(); const b = $('syncb'); b.dataset.tip = '共修中，由帶領者控制'; tipFlash(b) }
}, true);
document.addEventListener('keydown', e => { if (SY.role === 'fol' && !$('player').hidden && [' ', 'ArrowLeft', 'ArrowRight', '<', '>'].includes(e.key) && e.target.tagName !== 'INPUT') e.stopPropagation() }, true);
// a reload keeps the room: the leader reconnects; a follower taps 加入 once more (audio needs a tap)
(() => {
  if (!SYNC_URL || self.BUNDLED) return;
  let s = null; try { s = JSON.parse(sessionStorage.getItem('paw:sync') || 'null') } catch (e) {}
  if (!s || !s.room) return;
  if (s.role === 'lead' && s.token) { Object.assign(SY, { role: 'lead', room: s.room, token: s.token }); syncConnect(); leadStart(); syncUI() }
  else if (s.role === 'fol') { try { sessionStorage.removeItem('paw:sync') } catch (e) {} window.SYNC_JOIN = s.room; syncPrompt() }
})();
// ---------- 雲端同步 (beta): sign in with Google; 常用 and 我的儀軌 follow the person to every device ----------
// The page goes to Google's own sign-in and comes back with a signed ID token (only openid + email). The sync server
// (worker/src/prefs.js) checks it with Google's keys and gives this device its own session token. Only the two lists are
// sent. paw:cloud keeps the token, the email, and per item when it last changed here, so the newest change wins.
// only with the app's own server (a ?sync= test server never receives a sign-in), or on this computer for development
const CLOUD_ON = !self.BUNDLED && (SYNC_URL === SYNC_DEFAULT || /^(localhost|127\.0\.0\.1)$/.test(location.hostname));
const CK = 'paw:cloud';
let CL = (() => { try { const c = JSON.parse(localStorage.getItem(CK)); return c && typeof c.tok === 'string' ? c : null } catch (e) { return null } })();
let CID = (() => { try { return localStorage.getItem('paw:gcid') || '' } catch (e) { return '' } })(); // Google client id, as the server gives it
let clMsg = '', clChain = 0, clBusy = false, clAgain = false, clTimer = 0, clDelArm = 0;
const clSave = () => { try { if (CL) localStorage.setItem(CK, JSON.stringify(CL)); else localStorage.removeItem(CK) } catch (e) {} };
const clPost = (path, body, keepalive) => fetch(SYNC_URL + path, { method: 'POST', cache: 'no-store', keepalive: !!keepalive, headers: { 'Content-Type': 'application/json', ...(CL ? { Authorization: 'Bearer ' + CL.tok } : {}) }, body: JSON.stringify(body || {}) });
function clStamp() { // note what changed in the two lists since the last look; -> true if anything did
  if (!CL) return false;
  const now = Date.now(); let ch = false;
  CL.f = CL.f || {}; CL.s = CL.s || {}; CL.sd = CL.sd || {};
  const fav = new Set(G.favs);
  for (const k of fav) if (!CL.f[k] || !CL.f[k][0]) { CL.f[k] = [1, now]; ch = true }
  for (const k in CL.f) if (CL.f[k][0] && !fav.has(k)) { CL.f[k] = [0, now]; ch = true }
  if (JSON.stringify(G.favs) !== JSON.stringify(CL.fo || [])) { CL.fo = [...G.favs]; CL.ft = now; ch = true }
  const ids = new Set();
  for (const q of G.seqs) { ids.add(q.id); const j = JSON.stringify([q.title, q.items]); if (!CL.s[q.id] || CL.s[q.id][1] !== j) { CL.s[q.id] = [now, j]; delete CL.sd[q.id]; ch = true } }
  for (const k in CL.s) if (!ids.has(k)) { CL.sd[k] = now; delete CL.s[k]; ch = true }
  if (ch) clSave();
  return ch;
}
const clDoc = () => ({ f: CL.f, fo: CL.fo || [], ft: CL.ft || 0, sd: CL.sd, s: Object.fromEntries(G.seqs.filter(q => CL.s[q.id]).map(q => [q.id, { t: CL.s[q.id][0], title: q.title, items: q.items }])) });
function clMerge(a, b) { // newest change wins, item by item (same as mergeDoc in worker/src/prefs.js)
  const out = { f: {}, fo: [], ft: 0, s: {}, sd: {} };
  for (const k of new Set([...Object.keys(a.f), ...Object.keys(b.f)])) { const x = a.f[k], y = b.f[k]; out.f[k] = !x ? y : !y ? x : y[1] > x[1] ? y : x }
  const o = b.ft > a.ft ? b : a; out.fo = o.fo; out.ft = o.ft;
  for (const k of new Set([...Object.keys(a.s), ...Object.keys(b.s), ...Object.keys(a.sd), ...Object.keys(b.sd)])) {
    const x = a.s[k], y = b.s[k], q = !x ? y : !y ? x : y.t > x.t ? y : x, del = Math.max(a.sd[k] || 0, b.sd[k] || 0);
    if (del && (!q || del >= q.t)) out.sd[k] = del; else if (q) out.s[k] = q;
  }
  return out;
}
function clClean(d) { // what comes from the server is checked again before it touches the page (ids end up in attributes)
  const FAV = /^(seq:)?[\w~-]{1,70}$/, SEQ = /^u[0-9a-z]{4,40}$/, IK = /^[0-9a-z]{1,40}$/, PRAC = /^[\w~-]{1,70}$/, ok = k => !(k in Object.prototype), num = v => typeof v === 'number' && isFinite(v);
  const o = d && typeof d === 'object' ? d : {}, out = { f: {}, fo: [], ft: num(o.ft) ? o.ft : 0, s: {}, sd: {} };
  for (const [k, v] of Object.entries(o.f || {})) if (ok(k) && FAV.test(k) && Array.isArray(v) && (v[0] === 0 || v[0] === 1) && num(v[1])) out.f[k] = [v[0], v[1]];
  if (Array.isArray(o.fo)) out.fo = o.fo.filter(k => typeof k === 'string' && FAV.test(k));
  for (const [k, q] of Object.entries(o.s || {})) if (ok(k) && SEQ.test(k) && q && num(q.t) && Array.isArray(q.items))
    out.s[k] = { t: q.t, title: String(q.title || '我的儀軌').slice(0, 80), items: q.items.filter(it => it && IK.test(it.k) && PRAC.test(it.p)).map(it => ({ k: it.k, p: it.p })) };
  for (const [k, v] of Object.entries(o.sd || {})) if (ok(k) && SEQ.test(k) && num(v)) out.sd[k] = v;
  return out;
}
function clApply(d) { // the merged lists become this device's
  const on = k => d.f[k] && d.f[k][0] === 1, favs = d.fo.filter(on);
  for (const k of Object.keys(d.f).filter(on).sort((x, y) => d.f[x][1] - d.f[y][1])) if (!favs.includes(k)) favs.push(k);
  G.favs = [...new Set(favs)];
  const keep = [];
  for (const q of G.seqs) {
    const r = d.s[q.id];
    if (r) { q.title = r.title; q.items = r.items.map(it => ({ k: it.k, p: it.p })); keep.push(q) }
    else { delete G.counts['seq:' + q.id]; G.hd = G.hd.filter(x => x !== 'seq:' + q.id) } // deleted on another device
  }
  for (const [id, r] of Object.entries(d.s)) if (!keep.some(q => q.id === id)) keep.push({ id, title: r.title, items: r.items.map(it => ({ k: it.k, p: it.p })) });
  G.seqs = keep;
  CL.f = d.f; CL.fo = [...G.favs]; CL.ft = d.ft; CL.sd = d.sd;
  CL.s = Object.fromEntries(G.seqs.map(q => [q.id, [d.s[q.id].t, JSON.stringify([q.title, q.items])]]));
}
const clNewer = (d, sv) => d.ft !== sv.ft || Object.keys(d.f).some(k => !sv.f[k] || sv.f[k][0] !== d.f[k][0] || sv.f[k][1] !== d.f[k][1])
  || Object.keys(d.s).some(k => !sv.s[k] || sv.s[k].t !== d.s[k].t) || Object.keys(d.sd).some(k => sv.sd[k] !== d.sd[k]);
async function clSync(bg) {
  clTimer = 0;
  if (!CL || !CLOUD_ON) return;
  if (clBusy) { clAgain = true; return }
  clBusy = true; clStamp();
  try {
    const r = await clPost('/prefs', { doc: clDoc() }, bg);
    if (r.status === 401) { CL = null; clSave(); clMsg = '已登出，請重新登入。'; return }
    if (r.status === 413) { clMsg = '資料太多，無法同步。'; return }
    if (!r.ok) throw new Error(r.status);
    const j = await r.json(), doc = clClean(j.doc), email = j.email;
    if (!CL) return; // signed out meanwhile
    clStamp(); // a change made while we waited is newer, and is kept
    const before = JSON.stringify([G.favs, G.seqs]), d = clMerge(clDoc(), doc);
    clApply(d); saveG();
    if (clNewer(d, doc) && ++clChain <= 2) clAgain = true; else clChain = 0; // this device still has something newer: send it (twice at most: a fast clock is cut to the server's time)
    if (typeof email === 'string') CL.email = email;
    CL.at = Date.now(); clSave(); clMsg = '';
    if (JSON.stringify([G.favs, G.seqs]) !== before) { if (!$('home').hidden) renderHome(); else if (!$('editor').hidden && editing() && document.activeElement !== $('ename')) renderEditor() }
  } catch (e) { clMsg = navigator.onLine === false ? '' : '暫時無法同步，稍後會再試。' }
  finally { clBusy = false; clUI(); if (clAgain) { clAgain = false; clLater(1500) } }
}
const clLater = (ms = 4000) => { if (!CL) return; clearTimeout(clTimer); clTimer = setTimeout(clSync, ms) };
window.clDirty = () => { if (CL && clStamp()) { clChain = 0; clLater() } };
async function clConfig() { // the server says whether sign-in is open, and with which Google client id
  try {
    const r = await clPost('/auth/config');
    CID = r.ok ? String((await r.json()).client_id || '') : r.status === 404 ? '' : CID;
    try { if (CID) localStorage.setItem('paw:gcid', CID); else localStorage.removeItem('paw:gcid') } catch (e) {}
  } catch (e) {}
}
const clRnd = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => (b % 36).toString(36)).join('');
async function clSignIn() {
  if (!CID) await clConfig();
  if (!CID) { clMsg = '暫時無法登入，請稍後再試。'; return clUI() }
  const st = { nonce: clRnd(), state: clRnd(), at: Date.now() };
  try { localStorage.setItem('paw:gauth', JSON.stringify(st)) } catch (e) {}
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: CID, redirect_uri: location.origin + location.pathname,
    response_type: 'id_token', scope: 'openid email', nonce: st.nonce, state: st.state, prompt: 'select_account' });
}
async function clFinish(idt, nonce) {
  clMsg = '登入中…'; clUI();
  try {
    const r = await clPost('/auth/google', { id_token: idt, nonce });
    if (!r.ok) throw new Error(r.status);
    const { token, email } = await r.json();
    if (!/^[0-9a-f]{64}\.[0-9a-f]{64}$/.test(token)) throw new Error('token');
    CL = { tok: token, email: String(email || ''), f: {}, s: {}, sd: {}, fo: [], ft: 0 }; clSave(); clMsg = '';
    await clSync();
  } catch (e) { clMsg = '登入失敗，請再試一次。' }
  clUI();
}
// back from Google: #id_token=…&state=… (or #error=…); handled before route() sees the hash
(() => {
  if (!/^#(.*&)?(id_token|error)=/.test(location.hash)) return;
  const q = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search + '#settings');
  let st = null; try { st = JSON.parse(localStorage.getItem('paw:gauth') || 'null'); localStorage.removeItem('paw:gauth') } catch (e) {}
  const ok = CLOUD_ON && st && typeof st.state === 'string' && q.get('state') === st.state && Date.now() - st.at < 15 * 60e3;
  if (ok && q.get('id_token')) clFinish(q.get('id_token'), st.nonce);
  else if (q.get('error') !== 'access_denied') clMsg = '登入失敗，請再試一次。';
})();
function clUI() {
  $('clsec').hidden = !CLOUD_ON || !(CID || CL);
  $('clout').hidden = !!CL; $('clon').hidden = !CL;
  if (CL) { const t = CL.at ? new Date(CL.at) : null; $('clwho').textContent = CL.email + (t ? `・${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')} 已同步` : '') }
  $('clmsg').textContent = clMsg; $('cldel').textContent = clDelArm ? '再按一次確認刪除' : '刪除雲端資料';
}
function clShow() { clDelArm = 0; clUI(); if (!CLOUD_ON) return; if (CL) clSync(); else clConfig().then(clUI) }
$('clin').onclick = clSignIn;
$('clexit').onclick = () => { if (CL) clPost('/logout').catch(() => {}); CL = null; clSave(); clMsg = ''; clUI() }; // this device's lists stay as they are
$('cldel').onclick = async () => {
  if (!clDelArm) { clDelArm = setTimeout(() => { clDelArm = 0; clUI() }, 4000); return clUI() }
  clearTimeout(clDelArm); clDelArm = 0;
  try { const r = await clPost('/account/delete'); if (!r.ok && r.status !== 401) throw 0; CL = null; clSave(); clMsg = '雲端資料已刪除。' } catch (e) { clMsg = '無法連線，請稍後再試。' }
  clUI();
};
$('cloudguide').hidden = !CLOUD_ON;
if (CL && CLOUD_ON) setTimeout(clSync, 1500);
// when it syncs: pull on open and whenever the app comes back to the screen; push 4 s after a change, at once when the
// app goes to the background (keepalive: the request finishes even if the page is frozen), and right after sign-in
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') return clLater(800);
  if (CL && (clTimer || clStamp())) { clearTimeout(clTimer); clTimer = 0; clSync(true) }
});
addEventListener('online', () => clLater(800));
AUD.addEventListener('play', () => leadTick()); AUD.addEventListener('pause', () => leadTick()); AUD.addEventListener('seeked', () => leadTick());
addEventListener('hashchange', route);
if (/[?&]debug\b/.test(location.search)) window.__paw = { G: () => G, saveG, AUD, marks: () => marks, M: () => M, cursor, state: () => state, sync: () => ({ ...SY, ws: !!SY.ws, skip: [...SKIP] }), pos: () => [AUD.currentTime, Date.now() + SY.off, AUD.playbackRate] };
route();
}
