// Service worker minimal : l'app s'ouvre même sans réseau (fichiers de l'app en cache).
// Stratégie « réseau d'abord » : une nouvelle version en ligne est prise immédiatement.
// Changer VERSION à chaque mise en ligne qui modifie la liste ci-dessous.
const VERSION = 'mestrains-v1';
const SHELL = [
  './', 'index.html', 'styles.css', 'stations.json', 'manifest.webmanifest',
  'js/app.js', 'js/api.js', 'js/clock.js', 'js/config.js', 'js/errors.js', 'js/favorites.js', 'js/mock.js',
  'icons/icon.svg', 'icons/icon-32.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // le relais n'est jamais mis en cache ici
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
