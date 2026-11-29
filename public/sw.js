const CACHE_NAME = 'awaaz-health-v1';
const APP_SHELL = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).catch(() => caches.match('/index.html'));
    })
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Awaaz Health',
    body: 'Dawai ka time ho gaya hai.',
    reminderId: '',
    spokenText: 'Dawai ka time ho gaya hai.',
    type: 'medication',
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.svg',
      badge: '/icons/icon-192.svg',
      vibrate: [200, 100, 200],
      requireInteraction: true,
      data: payload,
      actions: [
        { action: 'taken', title: 'Le li (Taken)' },
        { action: 'snooze', title: '10 min baad' },
      ],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action || 'open';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'NOTIFICATION_ACTION',
            action,
            payload: data,
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        const params = new URLSearchParams({
          notifAction: action,
          reminderId: data.reminderId || '',
          spokenText: data.spokenText || data.body || '',
        });
        return self.clients.openWindow(`/?${params.toString()}`);
      }
    })
  );
});
