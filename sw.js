// Service Worker: App-Dateien zwischenspeichern, Daten immer live von Supabase holen.
const CACHE = 'kochbuch-v022';
const DATEIEN = ['./', 'index.html', 'styles.css', 'config.js', 'app.js', 'teonet.js', 'rezept-pdf.js', 'docx-import.js', 'vendor/pdf-lib.min.js',
'manifest.webmanifest', 'icons/favicon.ico', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png', 'anleitung.html', 'changelog.html'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const eigen = url.origin === location.origin;
  const cdn = url.hostname === 'cdn.jsdelivr.net';
  if (!eigen && !cdn) return; // Supabase-Anfragen nie zwischenspeichern
  // Netzwerk zuerst (damit Updates sofort ankommen), sonst Zwischenspeicher
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const kopie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, kopie)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
// Gemeinsamer Code: f1527215de0c
