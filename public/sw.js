// Minimal service worker so the app is installable. It deliberately caches NOTHING,
// so private pages and chat data are never stored by the service worker.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
