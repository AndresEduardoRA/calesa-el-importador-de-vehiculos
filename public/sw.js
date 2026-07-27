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
