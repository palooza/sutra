// Offline cache: app shell + every practice's data. Bump VERSION when files change.
const VERSION = 'v2';
const SHELL = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'practices.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(SHELL);
    const list = await (await fetch('practices.json')).json();
    for (const p of list) await c.addAll(p.files.map(f => `data/${p.id}/${f}`));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const hit = await caches.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && new URL(e.request.url).origin === location.origin) {
      const c = await caches.open(VERSION); c.put(e.request, res.clone());
    }
    return res;
  })());
});
