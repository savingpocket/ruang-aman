const CACHE_NAME = 'ruang-alika-shell-v2';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/offline.html',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(SHELL_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // CRITICAL SECURITY RULE: NEVER cache API endpoints or message content
  if (url.pathname.startsWith('/api/')) {
    return; // Pass through directly to network, no cache
  }

  // Handle navigation requests (HTML pages)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => {
        return caches.match('/offline.html') || caches.match('/');
      })
    );
    return;
  }

  // Cache-first for static shell assets, network fallback
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).then((networkResponse) => {
        // Only cache valid GET responses for static assets (scripts, styles, fonts, images)
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          event.request.method === 'GET' &&
          (url.pathname.endsWith('.js') ||
           url.pathname.endsWith('.css') ||
           url.pathname.endsWith('.png') ||
           url.pathname.endsWith('.svg') ||
           url.pathname.endsWith('.woff2') ||
           url.origin.includes('fonts.gstatic.com'))
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      });
    })
  );
});

// =========================================================================
// BACKGROUND WEB PUSH & FCM NOTIFICATION HANDLER (Android, iOS PWA, Desktop)
// =========================================================================
function getGenericBodyByType(type) {
  if (type === 'NEW_REPLY') {
    return 'Kamu mendapatkan balasan baru.';
  }
  if (type === 'UNREAD_REMINDER') {
    return 'Ada pesan yang belum sempat kamu baca.';
  }
  return 'Kamu menerima pesan baru. Ada seseorang yang ingin menyampaikan sesuatu kepadamu.';
}

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = {};
  }

  const data = payload.data || {};
  const notification = payload.notification || {};
  const type = data.type || 'NEW_MESSAGE';
  const conversationId = data.conversation_id || '';
  const messageId = data.message_id || '';
  const notificationId = data.notification_id || messageId || `ruang_aman_${Date.now()}`;

  // Privacy-first: ALWAYS use generic copy, never expose private message content
  const title = notification.title || data.title || 'Ruang Aman';
  const body = notification.body || data.body || getGenericBodyByType(type);
  const targetUrl = data.url || (conversationId ? `/?conversation=${encodeURIComponent(conversationId)}` : '/');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // Avoid noisy duplicate OS notification if user is actively focused on this exact thread
      const isViewingSameThread = windowClients.some((client) => {
        if (!client.focused && client.visibilityState !== 'visible') return false;
        if (!conversationId) return false;
        try {
          const clientUrl = new URL(client.url);
          return clientUrl.searchParams.get('conversation') === conversationId;
        } catch {
          return false;
        }
      });

      if (isViewingSameThread) {
        return;
      }

      return self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: `ruang-aman-${notificationId}`,
        renotify: false,
        data: {
          type,
          notification_id: notificationId,
          conversation_id: conversationId,
          message_id: messageId,
          url: targetUrl,
        },
      });
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData = (event.notification && event.notification.data) || {};
  const conversationId = notifData.conversation_id || '';
  const targetUrl =
    notifData.url ||
    (conversationId ? `/?conversation=${encodeURIComponent(conversationId)}` : '/');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        try {
          const clientUrl = new URL(client.url);
          if (clientUrl.origin === self.location.origin && 'focus' in client) {
            client.postMessage({
              type: 'OPEN_CONVERSATION',
              conversationId,
              messageId: notifData.message_id || '',
              notificationId: notifData.notification_id || '',
            });
            return client.focus();
          }
        } catch {
          // continue checking other clients
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
