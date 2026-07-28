// Incrementa la versión cuando cambies la estrategia de caché.
const CACHE = 'importadora-crm-v2'

const PRECACHE = ['/manifest.json', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (event) => {
  self.skipWaiting()

  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)))
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Elimina todas las versiones anteriores
      const keys = await caches.keys()

      await Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
      )

      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request

  if (request.method !== 'GET') {
    return
  }

  // Nunca cachear páginas HTML
  if (request.mode === 'navigate') {
    return
  }

  const url = new URL(request.url)

  // No interferir con rutas internas de Next.js
  if (url.pathname.startsWith('/_next/')) {
    return
  }

  // Solo cachear recursos estáticos
  const shouldCache =
    request.destination === 'image' ||
    request.destination === 'font' ||
    request.destination === 'style' ||
    request.destination === 'script' ||
    url.pathname === '/manifest.json'

  if (!shouldCache) {
    return
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request)

      if (cached) {
        return cached
      }

      const response = await fetch(request)

      if (response.ok) {
        const cache = await caches.open(CACHE)
        cache.put(request, response.clone())
      }

      return response
    })(),
  )
})

// ── Notificaciones push ──────────────────────────────────────────────────────
// Debe mantenerse equivalente a `src/app/api/sw/route.ts`: el rewrite
// `/sw.js → /api/sw` de next.config.ts solo aplica en producción, así que en
// desarrollo (y si el rewrite fallara) se sirve ESTE archivo. Sin estos
// handlers el push es intestable en local.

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
    data: { ref_table: data.ref_table, ref_id: data.ref_id },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const { ref_table, ref_id } = event.notification.data || {}

  let url = '/notificaciones'

  if (ref_table === 'vehicles' && ref_id) {
    url = `/vehiculos/${ref_id}`
  } else if (ref_table === 'leads' && ref_id) {
    url = `/leads/${ref_id}`
  } else if (ref_table === 'events') {
    url = '/agenda'
  }

  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })

      const existing = list.find((c) => c.url.includes(self.registration.scope))

      if (existing) {
        await existing.focus()
        await existing.navigate(url)
        return
      }

      await self.clients.openWindow(url)
    })(),
  )
})
