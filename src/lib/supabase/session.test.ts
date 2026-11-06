import { beforeEach, describe, expect, it, vi } from 'vitest'

// Simula un caller sin sesión (lo que manda pg_net: sin cookies) contra las
// dos ramas del gate — la lista corta que exime, y todo lo demás.
const getClaims = vi.fn()
vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({ auth: { getClaims } })),
}))

// Sin sesión, `getClaims` devuelve `{ data: null, error: null }`.
const NO_SESSION = { data: null, error: null }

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
  beforeEach(() => {
    getClaims.mockReset()
    getClaims.mockResolvedValue(NO_SESSION)
  })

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

  it.each([
    '/auth/invitacion',
    '/auth/callback',
    '/auth/login',
    '/auth/recuperar',
    '/auth/restablecer',
  ])(
    'deja pasar %s sin sesión: lo abre quien todavía no tiene cuenta o no recuerda su contraseña',
    async (pathname) => {
      const req = new NextRequest(
        `http://localhost${pathname}?token_hash=abc&type=invite`,
      )
      const res = await updateSession(req)
      expect(res.status).toBe(200)
      expect(res.headers.get('location')).toBeNull()
    },
  )

  it.each([
    '/auth/invitaciones-x',
    '/auth/recuperar-x',
    '/auth/restablecer-todo',
  ])(
    'no deja pasar sin sesión %s: sólo se parece a una ruta pública',
    async (pathname) => {
      const req = new NextRequest(`http://localhost${pathname}`)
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

describe('updateSession — identidad por claims', () => {
  const SESSION = { data: { claims: { sub: 'u1' } }, error: null }

  beforeEach(() => {
    getClaims.mockReset()
  })

  it('con sesión válida: deja pasar una ruta protegida', async () => {
    getClaims.mockResolvedValue(SESSION)
    const req = new NextRequest('http://localhost/dashboard')
    const res = await updateSession(req)
    expect(res.status).toBe(200)
    expect(res.headers.get('location')).toBeNull()
  })

  it('con sesión válida: /auth/login redirige a /dashboard', async () => {
    getClaims.mockResolvedValue(SESSION)
    const req = new NextRequest('http://localhost/auth/login')
    const res = await updateSession(req)
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('/dashboard')
  })

  it.each([
    ['JWT inválido', { data: null, error: { message: 'bad', status: 400 } }],
    ['fallo de red', { data: null, error: { message: 'fetch', status: 0 } }],
  ])('%s: se lee como sin usuario y redirige al login', async (_n, result) => {
    getClaims.mockResolvedValue(result)
    const req = new NextRequest('http://localhost/dashboard')
    const res = await updateSession(req)
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('/auth/login')
  })

  it('claims sin `sub`: sin usuario', async () => {
    getClaims.mockResolvedValue({ data: { claims: {} }, error: null })
    const req = new NextRequest('http://localhost/dashboard')
    const res = await updateSession(req)
    expect(res.status).toBe(307)
  })
})
