// Offline cache. Two parts:
// - the app shell (html, js, json, manifests) in a cache per version ('v' + APP_VERSION, from version.js: bump it
//   on every release); small, downloaded again on each update.
// - large files (audio, images, sounds, icons) listed in assets.json with a content hash, in the 'media' cache,
//   which survives updates: a file is downloaded again only when its hash changes. Entries are keyed
//   '<path>?h=<hash>', so a running old version keeps its files until the new one takes over.
// Cache names start with APP.cache (app.config.js), so apps on one origin keep apart; this worker only ever deletes its own.
importScripts('version.js', 'app.config.js');
const CP = self.APP.cache, VERSION = CP + 'v' + self.APP_VERSION, MEDIA = CP + 'media', HD = CP + 'hd', PREFS = CP + 'prefs';
const isShell = k => k.startsWith(CP) && /^v\d/.test(k.slice(CP.length)); // a version's shell cache of this app
const SHELL = ['./', 'index.html', 'version.js', 'app.config.js', 'app.js', 'counter.js', 'manifest.webmanifest', 'practices.json', 'rituals.json', 'notes.json', 'img/thangka.json', 't2s.js', 'lib/tibetan-date.js', 'lib/tib-days.js', 'assets.json'];
const abs = p => new URL(p, self.registration.scope).href;
const mkey = (p, h) => abs(p + '?h=' + h);
const hex = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    // auto-update off (set on the 說明 page): keep the installed version unless the user asked for this check
    const pc = await caches.open(PREFS), pr = await pc.match('autoupdate'), pref = pr ? await pr.text() : '1';
    if (pref === '0' && (await caches.keys()).some(k => isShell(k) && k !== VERSION)) throw new Error('auto update off');
    if (pref.startsWith('once:')) await pc.put('autoupdate', new Response(pref.slice(5))); // one manual check, then back to the setting
    // registered as sw.js?v=<version>: install only that version (a CDN edge may still serve the old version.js)
    const want = new URL(location.href).searchParams.get('v');
    if (want && want !== self.APP_VERSION) throw new Error('version.js not updated yet');
    const c = await caches.open(VERSION);
    const fresh = u => new Request(u, { cache: 'reload' });
    await c.addAll(SHELL.map(fresh));
    const assets = await (await c.match('assets.json')).json();
    const list = await (await c.match('practices.json')).json();
    // practice files with no hash (manifests, or audio added without rerunning tools/build_assets.py) go in the shell
    const loose = list.flatMap(p => p.files.map(f => `data/${p.id}/${f}`)).filter(f => !assets[f]);
    await c.addAll(loose.map(fresh));
    // large files: fetch only those whose hash is new. One cached under an older version's plain name
    // (before this cache existed) is reused when its content hash matches.
    const m = await caches.open(MEDIA), todo = [];
    for (const [p, h] of Object.entries(assets)) if (!await m.match(mkey(p, h))) todo.push([p, h]);
    const old = (await caches.keys()).filter(k => isShell(k) && k !== VERSION);
    let i = 0;
    const work = async () => {
      while (i < todo.length) {
        const [p, h] = todo[i++];
        for (const k of old) {
          const r = await (await caches.open(k)).match(abs(p), { ignoreSearch: true });
          if (r && r.status === 200) { const b = await r.arrayBuffer(); if (await hex(b) === h) { await m.put(mkey(p, h), new Response(b, { headers: r.headers })); break } }
        }
        if (await m.match(mkey(p, h))) continue;
        const r = await fetch(fresh(p));
        if (!r.ok) throw new Error('fetch ' + p);
        // a CDN edge may still serve the old file for a few minutes: never store it under the new hash
        const b = await r.arrayBuffer();
        if (await hex(b) !== h) throw new Error('stale ' + p);
        await m.put(mkey(p, h), new Response(b, { headers: r.headers }));
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    self.skipWaiting();
  })());
});
// HD recordings (manifest "hd") are not precached: they download when a person turns HD on, into their own
// cache so they survive updates. Their names carry a content hash; ones no current manifest names are dropped.
const isHd = u => /\/data\/[^/]+\/[^/]+\.m4a$/.test(new URL(u).pathname);
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (isShell(k) && k !== VERSION) await caches.delete(k);
    try {
      const c = await caches.open(VERSION);
      const assets = await (await c.match('assets.json')).json(), want = new Set(Object.entries(assets).map(([p, h]) => mkey(p, h)));
      const m = await caches.open(MEDIA);
      for (const r of await m.keys()) if (!want.has(r.url)) await m.delete(r);
      const keep = new Set();
      for (const p of await (await c.match('practices.json')).json()) {
        const mf = p.files.includes('manifest.json') && await c.match(`data/${p.id}/manifest.json`);
        if (mf) for (const f of Object.values((await mf.json()).hd || {})) keep.add(abs(`data/${p.id}/${f}`));
      }
      const h = await caches.open(HD);
      for (const r of await h.keys()) if (!keep.has(r.url)) await h.delete(r);
    } catch (err) {}
    await self.clients.claim();
  })());
});
// this version's hashes, read once from its own cache
let ASSETS;
const assetsMap = () => ASSETS || (ASSETS = caches.open(VERSION).then(c => c.match('assets.json')).then(r => r ? r.json() : {}).catch(() => ({})));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.pathname.includes('/demo/')) return; // intro video: never cached offline
  if (u.searchParams.has('fresh')) return; // update check: straight to the network, never cached
  e.respondWith((async () => {
    const scope = new URL(self.registration.scope);
    const rel = u.origin === scope.origin && u.pathname.startsWith(scope.pathname) ? decodeURIComponent(u.pathname.slice(scope.pathname.length)) : null;
    const h = rel && (await assetsMap())[rel];
    if (h) {
      const m = await caches.open(MEDIA), hit = await m.match(mkey(rel, h));
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.status === 200) { const cp = res.clone(); cp.arrayBuffer().then(async b => { if (await hex(b) === h) await m.put(mkey(rel, h), new Response(b, { headers: cp.headers })) }).catch(() => {}) }
      return res;
    }
    const hit = await (await caches.open(VERSION)).match(e.request, { ignoreSearch: true }) || await (await caches.open(HD)).match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.status === 200 && u.origin === location.origin) {
      const c = await caches.open(isHd(e.request.url) ? HD : VERSION); c.put(e.request, res.clone()).catch(() => {});
    }
    return res;
  })());
});
