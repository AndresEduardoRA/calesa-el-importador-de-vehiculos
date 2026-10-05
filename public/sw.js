// Service Worker sin caché.
// Mantiene únicamente:
// - Instalación de la PWA.
// - Notificaciones push.
// - Click en notificaciones.
//
// Al activarse elimina cualquier Cache Storage existente de versiones anteriores.

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Elimina todas las cachés creadas por versiones anteriores.
      const cacheNames = await caches.keys()

      await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)))

      await self.clients.claim()
    })(),
  )
})

// ── Notificaciones push ──────────────────────────────────────────────────────

self.addEventListener('push', (event) => {
  let data = {}

  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }

  const title = data.title || 'Nueva notificación'

  const options = {
    body: data.body || undefined,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.ref_id || 'default',
    data: {
      ref_table: data.ref_table,
      ref_id: data.ref_id,
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const { ref_table, ref_id } = event.notification.data || {}

  let url = '/notificaciones'

  if (ref_table === 'vehicles' && ref_id) {
    url = `/vehiculos/usa/${ref_id}`
  } else if (ref_table === 'leads' && ref_id) {
    url = `/leads/${ref_id}`
  } else if (ref_table === 'events') {
    url = '/agenda'
  } else if (ref_table === 'customs_declarations' && ref_id) {
    url = `/logistica/declaraciones/${ref_id}`
  } else if (ref_table === 'china_units' && ref_id) {
    url = `/china/unidades/${ref_id}`
  }

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })

      const existing = clients.find((client) =>
        client.url.startsWith(self.registration.scope),
      )

      if (existing) {
        await existing.focus()
        await existing.navigate(url)
        return
      }

      await self.clients.openWindow(url)
    })(),
  )
})
