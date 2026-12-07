/* Mapjesmaker service worker: keeps the site and its own face models on the device, so a second visit starts at once
 * and works offline. Only files from this site are handled; the CLIP model is kept by the model library itself. */
const BUILD = '__BUILD__';
const CACHE = `mapjesmaker-${BUILD}`;
const FOREVER = /\/(assets|models|ort)\//; // hashed or versioned files: never change under the same name

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('mapjesmaker-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || req.headers.has('range')) return;
  if (url.pathname.endsWith('/sw.js')) return;
  if (FOREVER.test(url.pathname)) e.respondWith(cacheFirst(req));
  else e.respondWith(networkFirst(req)); // pages: a new deploy shows up at once, the cache only helps when offline
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone()).catch(() => {});
  return res;
}
async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match(new URL('./', self.registration.scope)) : null);
    if (hit) return hit;
    throw err;
  }
}
