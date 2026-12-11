// Offline cache: the app is fully local-first, so a network-first-for-nothing
// strategy is fine — cache-first with a background refresh.
const CACHE = 'dawam-v2';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './css/print.css',
  './js/app.js',
  './js/util.js',
  './js/i18n.js',
  './js/store.js',
  './js/logic.js',
  './js/components.js',
  './js/report.js',
  './js/ui.js',
  './js/icons.js',
  './js/kioskcode.js',
  './js/views/punch.js',
  './js/views/kiosk.js',
  './js/views/dashboard.js',
  './js/views/employee.js',
  './js/views/people.js',
  './js/views/settings.js',
  './assets/vendor/qrcode-generator.js',
  './assets/fonts/messiri-local.css',
  './assets/fonts/plexmono-local.css',
  './assets/icons/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first with an offline fallback: a fresh copy is always used when the
// device is online, and the cached shell keeps the app working offline.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('./index.html')))
  );
});
