import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { FlowTransportOfferInput } from '@/features/configuracion/lib/flow-transport'
import { setFlowTransportOffer } from './flow-transport-actions'

function rpc(result: { error: { code?: string; message: string } | null }) {
  const fn = vi.fn((..._args: unknown[]) =>
    Promise.resolve({ data: null, ...result }),
  )
  vi.mocked(createClient).mockResolvedValue({
    rpc: fn,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return fn
}

const OFFER: FlowTransportOfferInput = {
  originPortIds: ['p1'],
  destinationPortIds: ['p2', 'p3'],
  carrierIds: ['c1'],
  shareFrom: null,
}

describe('setFlowTransportOffer', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reemplaza la oferta entera con el updated_at leído, y revalida la pantalla y el layout', async () => {
    const fn = rpc({ error: null })
    const res = await setFlowTransportOffer(
      'usa',
      OFFER,
      '2026-10-03T00:00:00Z',
    )
    expect(res).toEqual({ ok: true })
    expect(fn).toHaveBeenCalledWith('set_flow_transport_offer', {
      p_flow: 'usa',
      p_origin_port_ids: ['p1'],
      p_destination_port_ids: ['p2', 'p3'],
      p_carrier_ids: ['c1'],
      p_expected_updated_at: '2026-10-03T00:00:00Z',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/flujos')
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('compartida: manda el flujo del que toma la oferta', async () => {
    const fn = rpc({ error: null })
    await setFlowTransportOffer('parts', { ...OFFER, shareFrom: 'usa' })
    expect(fn).toHaveBeenCalledWith(
      'set_flow_transport_offer',
      expect.objectContaining({ p_flow: 'parts', p_share_from: 'usa' }),
    )
  })

  it('sin fila todavía (updated_at nulo) no manda el control de edición', async () => {
    const fn = rpc({ error: null })
    await setFlowTransportOffer('usa', OFFER, null)
    expect(fn.mock.calls[0]?.[1]).not.toHaveProperty('p_expected_updated_at')
  })

  it('una lista vacía se manda vacía: es «sin restricción», no «sin cambio»', async () => {
    const fn = rpc({ error: null })
    await setFlowTransportOffer('usa', {
      originPortIds: [],
      destinationPortIds: [],
      carrierIds: [],
      shareFrom: null,
    })
    expect(fn).toHaveBeenCalledWith(
      'set_flow_transport_offer',
      expect.objectContaining({
        p_origin_port_ids: [],
        p_destination_port_ids: [],
        p_carrier_ids: [],
      }),
    )
  })

  it('el mensaje de la base llega tal cual, sin revalidar', async () => {
    rpc({
      error: {
        code: '23514',
        message:
          'No se puede usar la oferta del flujo de USA: él ya usa la de otro.',
      },
    })
    const res = await setFlowTransportOffer('parts', {
      ...OFFER,
      shareFrom: 'usa',
    })
    expect(res).toEqual({
      error:
        'No se puede usar la oferta del flujo de USA: él ya usa la de otro.',
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('PT409 se marca como conflicto para ofrecer «Recargar»', async () => {
    rpc({ error: { code: 'PT409', message: 'cambió en otra pestaña' } })
    const res = await setFlowTransportOffer('usa', OFFER)
    expect(res).toEqual({ error: 'cambió en otra pestaña', conflict: true })
  })
})
