const CACHE_NAME = 'awaaz-health-v3';
const APP_SHELL = ['/manifest.json'];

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

  // Network-first for page navigations so new deployments never serve stale index.html
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Never fall back to index.html for JS/CSS/asset requests (prevents MIME type errors)
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/assets/') || /\.(js|css|wasm|json|svg|png)$/i.test(url.pathname)) {
    event.respondWith(fetch(event.request));
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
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
