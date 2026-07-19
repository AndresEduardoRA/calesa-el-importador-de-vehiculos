// Cambia la versión cada vez que modifiques la estrategia de caché.
const CACHE = 'importadora-crm-v2'

const PRECACHE = ['/', '/manifest.json', '/icon-192.png', '/icon-512.png']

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
      // Eliminar todas las versiones anteriores
      const keys = await caches.keys()

      await Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
      )

      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {return}

  // Nunca cachear páginas HTML
  if (event.request.mode === 'navigate') {
    return
  }

  const url = new URL(event.request.url)

  // Solo cachear recursos estáticos
  const shouldCache =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.jpeg') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.webp') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.woff') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.ttf') ||
    url.pathname === '/manifest.json'

  if (!shouldCache) {
    return
  }

  event.respondWith(
    caches.match(event.request).then(async (cached) => {
      if (cached) {
        return cached
      }

      const response = await fetch(event.request)

      if (response.ok) {
        const cache = await caches.open(CACHE)
        cache.put(event.request, response.clone())
      }

      return response
    }),
  )
})
