import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { revalidatePath } from 'next/cache'
import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { saveVehicleBodywork } from './vehicle-bodywork-actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

const VEHICLE = '11111111-1111-4111-8111-111111111111'
const SHOP = '22222222-2222-4222-8222-222222222222'
const SEEN = '2026-10-08T16:46:03.605304+00:00'

/** El `rpc` que la action hace; `error` es lo que devolvería la base. */
function supabaseWith(error: { code?: string; message: string } | null = null) {
  const rpc = vi.fn().mockResolvedValue({ data: null, error })
  vi.mocked(mockedCreateClient).mockResolvedValue({
    rpc,
  } as unknown as FakeSupabase)
  return rpc
}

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

describe('saveVehicleBodywork', () => {
  it('llama a set_vehicle_bodywork con todo y el updated_at que vio la pantalla', async () => {
    const rpc = supabaseWith()
    const res = await saveVehicleBodywork(
      VEHICLE,
      form({
        budget_amount: '1500.50',
        budget_currency: 'USD',
        shop_company_id: SHOP,
        notes: '  pintura completa  ',
        expected_updated_at: SEEN,
      }),
    )
    expect(res).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('set_vehicle_bodywork', {
      p_vehicle_id: VEHICLE,
      p_budget_currency: 'USD',
      p_budget_amount: 1500.5,
      p_shop_company_id: SHOP,
      p_notes: 'pintura completa',
      p_expected_updated_at: SEEN,
    })
    expect(revalidatePath).toHaveBeenCalledWith(
      `/logistica/vehiculo/${VEHICLE}`,
    )
    expect(revalidatePath).toHaveBeenCalledWith(`/vehiculos/usa/${VEHICLE}`)
  })

  it('lo vacío se omite: la base lo guarda NULL (sin fila se espera NULL)', async () => {
    const rpc = supabaseWith()
    await saveVehicleBodywork(
      VEHICLE,
      form({
        budget_amount: '',
        budget_currency: 'BOB',
        shop_company_id: '',
        notes: '   ',
        expected_updated_at: '',
      }),
    )
    expect(rpc).toHaveBeenCalledWith('set_vehicle_bodywork', {
      p_vehicle_id: VEHICLE,
      p_budget_currency: 'BOB',
    })
  })

  it('presupuesto 0 viaja como 0 (no lleva chapería), no como vacío', async () => {
    const rpc = supabaseWith()
    await saveVehicleBodywork(
      VEHICLE,
      form({ budget_amount: '0', budget_currency: 'USD' }),
    )
    expect(rpc).toHaveBeenCalledWith(
      'set_vehicle_bodywork',
      expect.objectContaining({ p_budget_amount: 0 }),
    )
  })

  it('rechaza antes de ir a la base un monto que no es número, negativo o una moneda rara', async () => {
    const rpc = supabaseWith()
    expect(
      await saveVehicleBodywork(
        VEHICLE,
        form({ budget_amount: 'abc', budget_currency: 'USD' }),
      ),
    ).toEqual({
      error:
        'El presupuesto tiene que ser un número mayor o igual a 0 (0 = no lleva chapería).',
    })
    expect(
      await saveVehicleBodywork(
        VEHICLE,
        form({ budget_amount: '-5', budget_currency: 'USD' }),
      ),
    ).toHaveProperty('error')
    expect(
      await saveVehicleBodywork(
        VEHICLE,
        form({ budget_amount: '5', budget_currency: 'EUR' }),
      ),
    ).toEqual({ error: 'La moneda del presupuesto tiene que ser USD o BOB.' })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('PT409: devuelve el mensaje de la base con conflict, sin revalidar', async () => {
    supabaseWith({
      code: 'PT409',
      message: 'La chapería de este vehículo cambió en otra pestaña…',
    })
    const res = await saveVehicleBodywork(
      VEHICLE,
      form({ budget_currency: 'USD', expected_updated_at: SEEN }),
    )
    expect(res).toEqual({
      error: 'La chapería de este vehículo cambió en otra pestaña…',
      conflict: true,
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('otro error (42501, 22023): el mensaje de la base, sin conflict', async () => {
    supabaseWith({
      code: '22023',
      message: 'La empresa elegida no es un taller…',
    })
    const res = await saveVehicleBodywork(
      VEHICLE,
      form({ budget_currency: 'USD', shop_company_id: SHOP }),
    )
    expect(res).toEqual({ error: 'La empresa elegida no es un taller…' })
  })
})
