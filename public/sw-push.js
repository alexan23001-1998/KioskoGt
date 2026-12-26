/* KioskoGT Service Worker Push & Notification Handlers */

self.addEventListener('push', (event) => {
  let payload = {
    title: 'KioskoGT',
    body: 'Tienes una nueva actualización en KioskoGT.',
    url: '/',
    tag: 'kioskogt-general',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: parsed.title || payload.title,
          body: parsed.body || payload.body,
          url: parsed.url || payload.url,
          tag: parsed.tag || payload.tag,
        };
      }
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            try {
              const absoluteTarget = new URL(targetUrl, self.location.origin).href;
              if (client.url !== absoluteTarget && 'navigate' in client) {
                client.navigate(absoluteTarget).catch(() => {});
              }
            } catch {
              // Ignore invalid URL
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING' && typeof self.skipWaiting === 'function') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'SHOW_NOTIFICATION') {
    const title = data.title || 'KioskoGT';
    const body = data.body || '';
    const url = data.url || '/';
    const tag = data.tag || `kioskogt-${Date.now()}`;
    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        vibrate: [120, 60, 120],
        data: { url },
      })
    );
  }
});

self.addEventListener('pushsubscriptionchange', () => {
  // Placeholder listener so browsers can cleanly handle subscription rotation
});
