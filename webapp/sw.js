// Service Worker der Browser-Version (6.14): App-Dateien aus dem Speicher, auch ohne Netz.
// Daten gehen nie über das Netz; der Service Worker sieht nur Anfragen nach App-Dateien.
// Bei jeder neuen Version VERSION erhöhen.

const VERSION = 'enams-log-0.2.0';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'variant.json', 'site_fields.json', 'css/app.css',
  'js/app.js', 'js/api.js', 'js/api-local.js', 'js/api-http.js', 'js/datasets.js', 'js/domain.js', 'js/export.js',
  'js/jsonschema.js', 'js/persist.js', 'js/store.js', 'js/time.js', 'js/uuid.js', 'js/views.js',
  'schemas/enams-full-1.schema.json', 'schemas/enams-interventions-1.schema.json', 'schemas/enams-logbook-1.schema.json',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('enams-log-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Zuerst aus dem Speicher; fehlt eine Datei, aus dem Netz.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch {
      if (req.mode === 'navigate') return cache.match('index.html');
      throw new Error('offline');
    }
  }));
});
