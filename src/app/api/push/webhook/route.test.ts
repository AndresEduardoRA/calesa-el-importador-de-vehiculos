import { afterEach, describe, expect, it, vi } from 'vitest'

// `web-push` y el cliente admin no son lo que se prueba acá — la ruta ya
// corta antes de llegar a ninguno de los dos en todos los casos de este
// archivo (el body no trae `record.recipient_id`). Se mockean para que
// `setVapidDetails` no reciba claves VAPID reales al importar el módulo.
vi.mock('web-push', () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: vi.fn().mockResolvedValue(undefined),
  },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(),
}))

import { NextRequest } from 'next/server'
import webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import * as routeModule from './route'

const { POST } = routeModule
const URL = 'http://localhost/api/push/webhook'

function postRequest(
  headers: Record<string, string> = {},
  body: Record<string, unknown> = {},
) {
  return new NextRequest(URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

describe('POST /api/push/webhook', () => {
  const originalSecret = process.env.PUSH_WEBHOOK_SECRET

  afterEach(() => {
    if (originalSecret == null) {
      delete process.env.PUSH_WEBHOOK_SECRET
    } else {
      process.env.PUSH_WEBHOOK_SECRET = originalSecret
    }
  })

  it('acepta la request cuando el secreto coincide', async () => {
    process.env.PUSH_WEBHOOK_SECRET = 'el-secreto-correcto'
    const res = await POST(
      postRequest({ 'x-push-secret': 'el-secreto-correcto' }),
    )
    expect(res.status).toBe(200)
  })

  it('no envía push del aviso retirado de llegada estimada de embarque (legado)', async () => {
    process.env.PUSH_WEBHOOK_SECRET = 'el-secreto-correcto'
    const res = await POST(
      postRequest(
        { 'x-push-secret': 'el-secreto-correcto' },
        {
          record: {
            recipient_id: 'user-1',
            type: 'shipment_eta_due',
            ref_table: 'shipments',
          },
        },
      ),
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('sí envía push del aviso de plazo de tributos', async () => {
    process.env.PUSH_WEBHOOK_SECRET = 'el-secreto-correcto'
    const eq = vi
      .fn()
      .mockResolvedValue({ data: [{ endpoint: 'e', p256dh: 'p', auth: 'a' }] })
    const select = vi.fn().mockReturnValue({ eq })
    const from = vi.fn().mockReturnValue({ select })
    vi.mocked(createAdminClient).mockReturnValue({ from } as never)
    vi.mocked(webpush.sendNotification).mockClear()

    const res = await POST(
      postRequest(
        { 'x-push-secret': 'el-secreto-correcto' },
        {
          record: {
            recipient_id: 'user-1',
            type: 'customs_tax_due',
            title: 'Tributos por vencer',
            ref_table: 'customs_declarations',
            ref_id: 'decl-1',
          },
        },
      ),
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, sent: 1, failed: 0 })
    expect(from).toHaveBeenCalledWith('push_subscriptions')
    const sentPayload = vi.mocked(webpush.sendNotification).mock.calls[0]?.[1]
    expect(JSON.parse(String(sentPayload))).toMatchObject({
      type: 'customs_tax_due',
      ref_table: 'customs_declarations',
      ref_id: 'decl-1',
    })
  })

  it('rechaza la request cuando el secreto no coincide', async () => {
    process.env.PUSH_WEBHOOK_SECRET = 'el-secreto-correcto'
    const res = await POST(postRequest({ 'x-push-secret': 'un-secreto-falso' }))
    expect(res.status).toBe(403)
  })

  it('rechaza la request cuando falta el header x-push-secret', async () => {
    process.env.PUSH_WEBHOOK_SECRET = 'el-secreto-correcto'
    const res = await POST(postRequest())
    expect(res.status).toBe(403)
  })

  it('falla CERRADA — rechaza todo si PUSH_WEBHOOK_SECRET no está definida', async () => {
    delete process.env.PUSH_WEBHOOK_SECRET
    // Ni siquiera con el secreto "correcto" de otras corridas: sin la env
    // var, no hay nada contra qué comparar, así que todo tiene que fallar.
    const res = await POST(postRequest({ 'x-push-secret': 'cualquier-cosa' }))
    expect(res.status).toBe(500)
  })

  it('no expone un handler GET — Next.js responde 405 por su cuenta', () => {
    expect((routeModule as Record<string, unknown>).GET).toBeUndefined()
  })
})
