import { describe, expect, it, vi } from 'vitest'

// Simula un caller sin sesión (lo que manda pg_net: sin cookies) contra las
// dos ramas del gate — la lista corta que exime, y todo lo demás.
vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
    },
  })),
}))

import { NextRequest } from 'next/server'
import { updateSession } from './session'

// Las rutas de API que NO están en PUBLIC_PATHS — deben seguir exigiendo
// sesión. Incluye `/api/push/subscribe` a propósito: ese endpoint sí recibe
// cookies del navegador, así que tiene que quedar detrás del gate como
// siempre.
const GATED_API_ROUTES = [
  '/api/build-id',
  '/api/logistica/chain',
  '/api/logistica/file-url',
  '/api/push/subscribe',
  '/api/share/generate',
  '/api/share/image',
  '/api/share/rewrite',
]

describe('updateSession — gate de sesión', () => {
  it.each(GATED_API_ROUTES)(
    'redirige %s a /auth/login sin sesión',
    async (pathname) => {
      const req = new NextRequest(`http://localhost${pathname}`, {
        method: 'POST',
      })
      const res = await updateSession(req)
      expect(res.status).toBe(307)
      expect(res.headers.get('location')).toContain('/auth/login')
    },
  )

  it('deja pasar POST /api/push/webhook sin sesión — tiene su propia auth', async () => {
    const req = new NextRequest('http://localhost/api/push/webhook', {
      method: 'POST',
    })
    const res = await updateSession(req)
    expect(res.status).not.toBe(307)
    expect(res.headers.get('location')).toBeNull()
  })
})
