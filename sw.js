// Offline cache for the app shell, and after-meal reminder notifications.
// The reminder server only sends { r: 'm:<random id>:30', at }; the words come from labels the app keeps on the phone.
const CACHE = 'symptom-diary-v2';
const META = 'sd-meta';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== META).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first (so updates arrive), fall back to cache when offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});

async function labels() {
  try {
    const c = await caches.open(META);
    const r = await c.match(new URL('__labels', self.registration.scope).href);
    return r ? await r.json() : {};
  } catch (e) { return {}; }
}
async function showReminder(msg) {
  const rid = String(msg.r || '');
  let title = 'Meal check-in', body = 'How do you feel after your meal? Tap to log it.';
  if (rid === 'test') { title = 'Test reminder'; body = 'Meal reminders are working on this phone.'; }
  const m = /^m:([A-Za-z0-9_-]+):(30|60)$/.exec(rid);
  if (m) {
    const food = (await labels())[m[1]];
    const when = m[2] === '30' ? '30 minutes' : '1 hour';
    body = food ? `${when} since ${food}. How do you feel? Tap to log it.` : `${when} since your meal. How do you feel? Tap to log it.`;
  }
  await self.registration.showNotification(title, {
    body, tag: rid || 'symptom-diary', renotify: true, timestamp: Number(msg.at) || Date.now(),
    icon: './icons/icon-192.png', data: { r: rid }
  });
}
self.addEventListener('push', e => {
  let msg = {};
  try { msg = (e.data && e.data.json()) || {}; } catch (err) { msg = {}; }
  // Every push has to show a notification, or the browser shows a generic one instead.
  e.waitUntil(showReminder(msg));
});
self.addEventListener('notificationclick', e => {
  const r = (e.notification.data || {}).r || '';
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(c => c.url.startsWith(self.registration.scope));
    if (w) {
      try { await w.focus(); } catch (err) { /* ignore */ }
      w.postMessage({ type: 'sd-open', r });
      return;
    }
    if (self.clients.openWindow) await self.clients.openWindow(new URL('./' + (r.startsWith('m:') ? '?ci=' + encodeURIComponent(r) : ''), self.registration.scope).href);
  })());
});
