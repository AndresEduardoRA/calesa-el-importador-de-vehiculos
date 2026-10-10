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
import { addVehiclePayment, setVehiclePaymentPurpose } from './actions'

/**
 * Paso 2 de chapería: el propósito de un pago. El alta lo marca con la casilla «Es pago de
 * chapería»; un pago ya registrado se marca o desmarca después. Sólo los `'bodywork'` cuentan
 * para el % de la chapería (lo decide la base, `_vehicle_bodywork_truth`).
 */

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

const VEHICLE = '11111111-1111-4111-8111-111111111111'
const PAYMENT = '33333333-3333-4333-8333-333333333333'

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    fd.set(k, v)
  }
  return fd
}

beforeEach(() => {
  vi.mocked(mockedCreateClient).mockReset()
  vi.mocked(revalidatePath).mockReset()
})

describe('addVehiclePayment — la casilla «Es pago de chapería»', () => {
  function supabaseForInsert() {
    const insert = vi.fn().mockResolvedValue({ error: null })
    vi.mocked(mockedCreateClient).mockResolvedValue({
      auth: {
        getClaims: vi
          .fn()
          .mockResolvedValue({ data: { claims: { sub: 'u1' } }, error: null }),
      },
      from: vi.fn(() => ({ insert })),
    } as unknown as FakeSupabase)
    return insert
  }

  it('marcada: el pago nace bodywork', async () => {
    const insert = supabaseForInsert()
    await addVehiclePayment(
      VEHICLE,
      form({
        lead_id: 'l1',
        concept: 'Chapería',
        amount_usd: '200',
        is_bodywork: 'on',
      }),
    )
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'bodywork', amount_usd: 200 }),
    )
    expect(revalidatePath).toHaveBeenCalledWith(
      `/logistica/vehiculo/${VEHICLE}`,
    )
  })

  it('sin marcar: el pago es del vehículo', async () => {
    const insert = supabaseForInsert()
    await addVehiclePayment(
      VEHICLE,
      form({ lead_id: 'l1', concept: 'Cuota 1', amount_usd: '500' }),
    )
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'vehicle' }),
    )
  })
})

describe('setVehiclePaymentPurpose', () => {
  function supabaseForUpdate(result: { data: unknown; error: unknown }) {
    const select = vi.fn().mockResolvedValue(result)
    const eq2 = vi.fn(() => ({ select }))
    const eq1 = vi.fn(() => ({ eq: eq2 }))
    const update = vi.fn(() => ({ eq: eq1 }))
    vi.mocked(mockedCreateClient).mockResolvedValue({
      from: vi.fn(() => ({ update })),
    } as unknown as FakeSupabase)
    return { update, eq1, eq2 }
  }

  it('marca el pago de ESE vehículo y revalida las dos fichas', async () => {
    const { update, eq1, eq2 } = supabaseForUpdate({
      data: [{ id: PAYMENT }],
      error: null,
    })
    const res = await setVehiclePaymentPurpose(VEHICLE, PAYMENT, 'bodywork')
    expect(res).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith({ purpose: 'bodywork' })
    expect(eq1).toHaveBeenCalledWith('id', PAYMENT)
    expect(eq2).toHaveBeenCalledWith('vehicle_id', VEHICLE)
    expect(revalidatePath).toHaveBeenCalledWith(`/vehiculos/usa/${VEHICLE}`)
    expect(revalidatePath).toHaveBeenCalledWith(
      `/logistica/vehiculo/${VEHICLE}`,
    )
  })

  it('la RLS no deja (0 filas: un asesor, un bloqueado o un pago borrado): lo dice en vez de callar', async () => {
    supabaseForUpdate({ data: [], error: null })
    const res = await setVehiclePaymentPurpose(VEHICLE, PAYMENT, 'vehicle')
    expect(res).toEqual({
      error:
        'No se pudo cambiar el pago: sólo el dueño y los administradores editan pagos, y el pago tiene que seguir vivo.',
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('un propósito fuera de la lista ni llega a la base', async () => {
    const { update } = supabaseForUpdate({ data: [], error: null })
    const res = await setVehiclePaymentPurpose(
      VEHICLE,
      PAYMENT,
      'repuesto' as unknown as 'vehicle',
    )
    expect(res).toEqual({ error: 'Propósito de pago inválido.' })
    expect(update).not.toHaveBeenCalled()
  })
})
