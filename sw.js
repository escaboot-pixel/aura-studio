/* =========================================================
   AURA Studio · Service Worker (modo offline)
   Estrategia: precaché del shell de la app y caché primero para
   los recursos locales; navegación con red primero y respaldo en caché.
   Sube el número de VERSION al cambiar archivos para invalidar la caché.
   ========================================================= */
const VERSION = 'v5';
const CACHE = `aura-studio-${VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './css/style.css?v=4',
  './js/util.js?v=4',
  './js/autotune-core.js?v=4',
  './js/autotune-worker.js',
  './js/auth.js?v=4',
  './js/generator.js?v=4',
  './js/autotune.js?v=4',
  './js/engine.js?v=4',
  './js/editor.js?v=4',
  './js/songgen.js?v=4',
  './js/song-studio.js?v=4',
  './js/ui.js?v=4',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('aura-studio-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navegación: red primero; si no hay conexión, index.html de la caché
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    );
    return;
  }

  // Resto de recursos: caché primero y actualización en segundo plano
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && (res.type === 'basic' || res.type === 'default')) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
