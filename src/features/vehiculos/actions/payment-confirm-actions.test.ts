import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/logistica/queries/logistics-permissions', () => ({
  getLogisticsPermissions: vi.fn(),
}))

import { revalidatePath } from 'next/cache'
import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { confirmVehiclePayment } from './actions'

/**
 * Confirmar un pago pendiente. La action sólo manda `is_confirmed`: quién y cuándo lo estampa la base
 * (20261008190000). El UPDATE lleva `is_confirmed = false` y `refund_status = 'none'`, así que un
 * segundo clic no toca la fila; con 0 filas se relee para distinguir «ya confirmado» (éxito) de «la
 * RLS no lo dejó».
 */

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

const VEHICLE = '11111111-1111-4111-8111-111111111111'
const PAYMENT = '33333333-3333-4333-8333-333333333333'

interface Fake {
  update: ReturnType<typeof vi.fn>
  eq: ReturnType<typeof vi.fn>
}

/** El constructor de consultas de supabase-js: cada `.eq` devuelve el mismo objeto y `await` resuelve. */
function supabase(opts: {
  updated: { id: string }[] | null
  updateError?: string
  current?: { is_confirmed: boolean; refund_status: string } | null
}): Fake {
  const eq = vi.fn()
  const updateChain: Record<string, unknown> = {}
  updateChain.eq = eq.mockReturnValue(updateChain)
  updateChain.select = vi.fn().mockResolvedValue({
    data: opts.updated,
    error: opts.updateError ? { message: opts.updateError } : null,
  })
  const update = vi.fn().mockReturnValue(updateChain)
  const readChain: Record<string, unknown> = {}
  readChain.eq = vi.fn().mockReturnValue(readChain)
  readChain.maybeSingle = vi
    .fn()
    .mockResolvedValue({ data: opts.current ?? null, error: null })
  const select = vi.fn().mockReturnValue(readChain)
  vi.mocked(mockedCreateClient).mockResolvedValue({
    from: vi.fn(() => ({ update, select })),
  } as unknown as FakeSupabase)
  return { update, eq }
}

beforeEach(() => {
  vi.mocked(mockedCreateClient).mockReset()
  vi.mocked(revalidatePath).mockReset()
})

describe('confirmVehiclePayment', () => {
  it('confirma un pendiente: sólo manda is_confirmed, acotado al pago pendiente sin devolución', async () => {
    const fake = supabase({ updated: [{ id: PAYMENT }] })
    const res = await confirmVehiclePayment(VEHICLE, PAYMENT)
    expect(res).toEqual({ ok: true })
    expect(fake.update).toHaveBeenCalledWith({ is_confirmed: true })
    expect(fake.eq.mock.calls).toEqual([
      ['id', PAYMENT],
      ['vehicle_id', VEHICLE],
      ['is_confirmed', false],
      ['refund_status', 'none'],
    ])
    expect(revalidatePath).toHaveBeenCalledWith(`/vehiculos/usa/${VEHICLE}`)
    expect(revalidatePath).toHaveBeenCalledWith(
      `/logistica/vehiculo/${VEHICLE}`,
    )
  })

  it('doble clic: el segundo toca 0 filas, el pago ya está confirmado y es un éxito sin error', async () => {
    supabase({
      updated: [],
      current: { is_confirmed: true, refund_status: 'none' },
    })
    expect(await confirmVehiclePayment(VEHICLE, PAYMENT)).toEqual({ ok: true })
  })

  it('0 filas y sigue pendiente: la RLS no lo dejó (o ya no existe) y lo dice', async () => {
    supabase({
      updated: [],
      current: { is_confirmed: false, refund_status: 'none' },
    })
    const res = await confirmVehiclePayment(VEHICLE, PAYMENT)
    expect(res).toEqual({
      error: expect.stringContaining('No se pudo confirmar'),
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('un pago que no se ve (borrado o ajeno) también da error', async () => {
    supabase({ updated: [], current: null })
    const res = await confirmVehiclePayment(VEHICLE, PAYMENT)
    expect(res).toEqual({
      error: expect.stringContaining('No se pudo confirmar'),
    })
  })

  it('con devolución no se confirma desde acá', async () => {
    supabase({
      updated: [],
      current: { is_confirmed: false, refund_status: 'pending' },
    })
    expect(await confirmVehiclePayment(VEHICLE, PAYMENT)).toEqual({
      error: 'Un pago con devolución no se confirma desde acá.',
    })
  })

  it('un error de la base se devuelve tal cual', async () => {
    supabase({ updated: null, updateError: 'boom' })
    expect(await confirmVehiclePayment(VEHICLE, PAYMENT)).toEqual({
      error: 'boom',
    })
  })
})
