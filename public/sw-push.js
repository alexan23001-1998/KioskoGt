/* KioskoGT Service Worker Push, Background Sync & Heads-Up Notification Handlers */

function buildNotificationOptions(payload) {
  const icon = '/pwa-192x192.png';
  const isUrgent = Boolean(payload && payload.urgent);
  return {
    body: (payload && payload.body) || 'Tienes una nueva actualización en KioskoGT.',
    icon,
    badge: icon,
    tag: (payload && payload.tag) || 'kioskogt-general',
    renotify: true,
    silent: false,
    requireInteraction: isUrgent,
    timestamp: Date.now(),
    vibrate: isUrgent ? [240, 100, 240, 100, 240] : [160, 80, 160],
    actions: [{ action: 'open', title: 'Abrir KioskoGT' }],
    data: { url: (payload && payload.url) || '/' },
  };
}

function updateBadgeCount(increment) {
  try {
    if (
      self.navigator &&
      typeof self.navigator.setAppBadge === 'function' &&
      increment
    ) {
      return self.navigator.setAppBadge();
    }
  } catch {
    // Ignore unsupported badge API
  }
  return Promise.resolve();
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'KioskoGT',
    body: 'Tienes una nueva actualización en KioskoGT.',
    url: '/',
    tag: 'kioskogt-general',
    urgent: true,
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
          urgent: parsed.urgent !== false,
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
    Promise.all([
      self.registration.showNotification(
        payload.title,
        buildNotificationOptions(payload)
      ),
      updateBadgeCount(true),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    Promise.all([
      (async () => {
        try {
          if (self.navigator && typeof self.navigator.clearAppBadge === 'function') {
            await self.navigator.clearAppBadge();
          }
        } catch {
          // Ignore
        }
      })(),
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
        }),
    ])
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
    event.waitUntil(
      Promise.all([
        self.registration.showNotification(
          title,
          buildNotificationOptions({
            body: data.body || '',
            url: data.url || '/',
            tag: data.tag || `kioskogt-${Date.now()}`,
            urgent: Boolean(data.urgent),
          })
        ),
        updateBadgeCount(true),
      ])
    );
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'kioskogt-bg-sync') {
    event.waitUntil(Promise.resolve());
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'kioskogt-bg-sync') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'BACKGROUND_SYNC_PING' });
        });
      })
    );
  }
});

self.addEventListener('pushsubscriptionchange', () => {
  // Ready for future Web Push / FCM subscription rotation
});
