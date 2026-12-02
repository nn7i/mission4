// Offline cache. App files: served from cache, refreshed in the background.
// data.json: network first, so a replaced file shows up on the next open.
const CACHE = 'mission4-v2';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'data.json', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const net = fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  });
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  if (url.pathname.endsWith('data.json')) {
    e.respondWith(net.catch(cached));
  } else {
    e.waitUntil(net.catch(() => {}));
    e.respondWith(cached().then(hit => hit || net));
  }
});

// tapping a timer notification brings the app back to the front
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(cs => cs[0] ? cs[0].focus() : clients.openWindow('./')));
});
