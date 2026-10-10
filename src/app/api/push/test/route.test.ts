import { describe, expect, it, vi } from 'vitest'

vi.mock('web-push', () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: vi.fn(),
  },
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import webpush from 'web-push'
import { createClient as mockedCreateClient } from '@/lib/supabase/server'
import { POST } from './route'

const sendNotification = vi.mocked(webpush.sendNotification)

type FakeSupabase = {
  auth: {
    getClaims: () => Promise<{
      data: { claims: { sub: string } } | null
      error: null
    }>
  }
  from: (table: string) => unknown
}

function fakeSupabase(opts: {
  user: { id: string } | null
  subs: Array<{ endpoint: string; p256dh: string; auth: string }>
  deletedEndpoints: string[]
}): FakeSupabase {
  return {
    auth: {
      getClaims: () =>
        Promise.resolve({
          data: opts.user ? { claims: { sub: opts.user.id } } : null,
          error: null,
        }),
    },
    from: vi.fn((table: string) => {
      if (table !== 'push_subscriptions') {
        throw new Error(`tabla inesperada: ${table}`)
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ data: opts.subs, error: null })),
        })),
        delete: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn((_col: string, endpoint: string) => {
              opts.deletedEndpoints.push(endpoint)
              return Promise.resolve({ error: null })
            }),
          })),
        })),
      }
    }),
  }
}

describe('POST /api/push/test', () => {
  it('rechaza sin sesión', async () => {
    vi.mocked(mockedCreateClient).mockResolvedValue(
      fakeSupabase({ user: null, subs: [], deletedEndpoints: [] }) as never,
    )
    const res = await POST()
    expect(res.status).toBe(401)
  })

  it('devuelve 404 si el usuario no tiene suscripciones guardadas', async () => {
    vi.mocked(mockedCreateClient).mockResolvedValue(
      fakeSupabase({
        user: { id: 'user-1' },
        subs: [],
        deletedEndpoints: [],
      }) as never,
    )
    const res = await POST()
    expect(res.status).toBe(404)
  })

  it('envía la push a cada suscripción del usuario y reporta cuántas llegaron', async () => {
    sendNotification.mockResolvedValue(undefined as never)
    vi.mocked(mockedCreateClient).mockResolvedValue(
      fakeSupabase({
        user: { id: 'user-1' },
        subs: [
          { endpoint: 'https://ep1', p256dh: 'p1', auth: 'a1' },
          { endpoint: 'https://ep2', p256dh: 'p2', auth: 'a2' },
        ],
        deletedEndpoints: [],
      }) as never,
    )
    const res = await POST()
    const json = await res.json()
    expect(res.status).toBe(200)
    expect(json).toEqual({ ok: true, sent: 2, failed: 0 })
    expect(sendNotification).toHaveBeenCalledTimes(2)
  })

  it('borra la suscripción cuando el proveedor responde 410 (expirada)', async () => {
    sendNotification.mockRejectedValueOnce({ statusCode: 410 })
    const deletedEndpoints: string[] = []
    vi.mocked(mockedCreateClient).mockResolvedValue(
      fakeSupabase({
        user: { id: 'user-1' },
        subs: [{ endpoint: 'https://ep-vieja', p256dh: 'p1', auth: 'a1' }],
        deletedEndpoints,
      }) as never,
    )
    const res = await POST()
    expect(res.status).toBe(502)
    expect(deletedEndpoints).toEqual(['https://ep-vieja'])
  })
})
