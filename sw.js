// Offline cache: app shell + every practice's data. The version lives in version.js: bump it when files change.
importScripts('version.js');
const VERSION = 'v' + self.APP_VERSION;
const SHELL = ['./', 'index.html', 'version.js', 'app.js', 'counter.js', 'lib/qrcode.js', 'manifest.webmanifest', 'practices.json', 'rituals.json', 'notes.json', 'img/thangka.json', 't2s.js', 'lib/tibetan-date.js', 'lib/tib-days.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
  'sounds/bell1.mp3', 'sounds/bell3.mp3', 'sounds/silence.mp3'];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    // auto-update off (set on the 說明 page): keep the installed version unless the user asked for this check
    const pc = await caches.open('prefs'), pr = await pc.match('autoupdate'), pref = pr ? await pr.text() : '1';
    if (pref === '0' && (await caches.keys()).some(k => /^v\d/.test(k) && k !== VERSION)) throw new Error('auto update off');
    if (pref.startsWith('once:')) await pc.put('autoupdate', new Response(pref.slice(5))); // one manual check, then back to the setting
    // registered as sw.js?v=<version>: install only that version (a CDN edge may still serve the old version.js)
    const want = new URL(location.href).searchParams.get('v');
    if (want && want !== self.APP_VERSION) throw new Error('version.js not updated yet');
    const c = await caches.open(VERSION);
    const fresh = u => new Request(u, { cache: 'reload' });
    await c.addAll(SHELL.map(fresh));
    const list = await (await fetch(fresh('practices.json'))).json();
    for (const p of list) await c.addAll(p.files.map(f => fresh(`data/${p.id}/${f}`)));
    const art = await (await fetch(fresh('img/thangka.json'))).json();
    await c.addAll(Object.keys(art).flatMap(k => [`img/thangka/${k}-h.jpg`, `img/thangka/${k}.jpg`]).map(fresh));
    self.skipWaiting();
  })());
});
// HD recordings (manifest "hd") are not precached: they download when a person turns HD on, into their own
// cache so they survive updates. Their names carry a content hash; ones no current manifest names are dropped.
const HD = 'hd', isHd = u => /\/data\/[^/]+\/[^/]+\.m4a$/.test(new URL(u).pathname);
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== 'prefs' && k !== HD) await caches.delete(k);
    try {
      const c = await caches.open(VERSION), keep = new Set();
      for (const p of await (await c.match('practices.json')).json()) {
        const m = p.files.includes('manifest.json') && await c.match(`data/${p.id}/manifest.json`);
        if (m) for (const f of Object.values((await m.json()).hd || {})) keep.add(new URL(`data/${p.id}/${f}`, self.registration.scope).href);
      }
      const h = await caches.open(HD);
      for (const r of await h.keys()) if (!keep.has(r.url)) await h.delete(r);
    } catch (err) {}
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.pathname.includes('/demo/')) return; // intro video: never cached offline
  if (u.searchParams.has('fresh')) return; // update check: straight to the network, never cached
  e.respondWith((async () => {
    const hit = await caches.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && new URL(e.request.url).origin === location.origin) {
      const c = await caches.open(isHd(e.request.url) ? HD : VERSION); c.put(e.request, res.clone());
    }
    return res;
  })());
});
