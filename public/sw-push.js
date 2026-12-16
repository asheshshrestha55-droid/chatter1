self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data = {
    title: 'Chatter',
    body: 'You have a new message on Chatter.',
    tag: 'chatter-alert',
    url: '/',
  };
  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === 'object') {
      data = {
        title: typeof parsed.title === 'string' ? parsed.title : data.title,
        body: typeof parsed.body === 'string' ? parsed.body : data.body,
        tag: typeof parsed.tag === 'string' ? parsed.tag : data.tag,
        url: typeof parsed.url === 'string' ? parsed.url : data.url,
      };
    }
  } catch {
    const text = event.data.text();
    if (text) data.body = text;
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: data.tag,
      renotify: true,
      data: { url: data.url },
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
