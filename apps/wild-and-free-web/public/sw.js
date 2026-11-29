// Service worker mínimo: hace la web instalable y permite mostrar
// notificaciones nativas (también en móvil) sin cachear assets.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Sin caché: dejamos que el navegador resuelva todas las peticiones.
// El handler existe para que la web cumpla los requisitos de instalación PWA.
self.addEventListener('fetch', () => {});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/the-wild-times';

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of allClients) {
        if ('navigate' in client) {
          try {
            await client.navigate(url);
          } catch (_err) {
            // Si no se puede navegar, al menos enfocamos la ventana.
          }
        }
        if ('focus' in client) {
          await client.focus();
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(url);
      }
    })()
  );
});
