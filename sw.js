const CACHE_NAME = 'life-atlas-shell-v66';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css?v=66',
  './app.js?v=66',
  './manifest.webmanifest',
  './icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('life-atlas-shell-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.hostname.includes('gitcode.com')) return;
  if (event.request.method !== 'GET' || event.request.cache === 'no-store' || url.origin !== self.location.origin) return;
  if (['image', 'video', 'audio'].includes(event.request.destination) && !url.pathname.endsWith('/icon.svg')) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request, { cacheName: CACHE_NAME }))
  );
});
