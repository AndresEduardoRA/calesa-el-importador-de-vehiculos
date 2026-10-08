import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
// Paso 3b: el aviso de fase del modal sale de la misma lectura que el de Transporte.
vi.mock('./vehicle-transport', () => ({
  getVehiclePhaseGuards: vi.fn(() =>
    Promise.resolve({
      phaseLock: { phaseName: 'Chaperio', fieldKeys: ['bodywork.budget'] },
      containerWindow: null,
    }),
  ),
}))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { getVehicleBodyworkCard, toBodyworkStatus } from './vehicle-bodywork'

/**
 * La fila de `vehicle_bodywork_status` → lo que pinta la tarjeta. Lo importante: sin
 * `can_read_amounts` la tarjeta no recibe NINGÚN monto (aunque la base ya los manda NULL, la
 * traducción no inventa un 0), y los talleres sólo se piden con la clave de escribir.
 */

type FakeSupabase = Awaited<ReturnType<typeof createClient>>
type Row = Parameters<typeof toBodyworkStatus>[0]

function row(over: Record<string, unknown> = {}): Row {
  return {
    vehicle_id: 'v1',
    has_row: true,
    budget_amount: 1000,
    budget_currency: 'USD',
    shop_company_id: 's1',
    shop_name: 'ALEJO',
    shop_phone: null,
    notes: null,
    updated_at: '2026-10-08T16:46:03.605304+00:00',
    workshop_arrived_at: null,
    can_read_amounts: true,
    paid_amount: 350,
    paid_pct: 35,
    bob_per_usd: 12,
    converted_count: 1,
    converted_source_amount: 1200,
    unconverted_count: 0,
    unconverted_source_amount: 0,
    thresholds: [],
    ...over,
  } as unknown as Row
}

beforeEach(() => {
  vi.mocked(mockedCreateClient).mockReset()
})

describe('toBodyworkStatus', () => {
  it('con montos', () => {
    expect(toBodyworkStatus(row())).toEqual({
      vehicleId: 'v1',
      hasRow: true,
      budgetAmount: 1000,
      budgetCurrency: 'USD',
      shop: { id: 's1', name: 'ALEJO', phone: null },
      notes: null,
      updatedAt: '2026-10-08T16:46:03.605304+00:00',
      workshopArrivedAt: null,
      amounts: {
        paid: 350,
        paidPct: 35,
        bobPerUsd: 12,
        convertedCount: 1,
        convertedSource: 1200,
        unconvertedCount: 0,
        unconvertedSource: 0,
      },
      thresholds: [],
    })
  })

  it('sin can_read_amounts: amounts null', () => {
    expect(
      toBodyworkStatus(
        row({ can_read_amounts: false, paid_amount: null, paid_pct: null }),
      ).amounts,
    ).toBeNull()
  })

  it('sin fila: sin moneda ni chapista; el taller borrado (id NULL) no se nombra', () => {
    const s = toBodyworkStatus(
      row({
        has_row: false,
        budget_amount: null,
        budget_currency: null,
        shop_company_id: null,
        shop_name: null,
        updated_at: null,
      }),
    )
    expect(s.hasRow).toBe(false)
    expect(s.budgetCurrency).toBeNull()
    expect(s.shop).toBeNull()
    expect(s.updatedAt).toBeNull()
  })
})

describe('getVehicleBodyworkCard', () => {
  function supabase(statusRows: unknown[]) {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === 'vehicle_bodywork_status'
          ? { data: statusRows, error: null }
          : { data: [{ id: 's1', name: 'ALEJO', phone: null }], error: null },
      ),
    )
    vi.mocked(mockedCreateClient).mockResolvedValue({
      rpc,
    } as unknown as FakeSupabase)
    return rpc
  }

  it('sin la clave no pide los talleres', async () => {
    const rpc = supabase([row()])
    const card = await getVehicleBodyworkCard('v1', false)
    expect(card.shopOptions).toBeNull()
    expect(card.phaseLock).toBeNull()
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('vehicle_bodywork_status', {
      p_vehicle_ids: ['v1'],
    })
  })

  it('con la clave, los talleres; sin fila de la RPC (sin acceso o papelera), status null', async () => {
    supabase([])
    const card = await getVehicleBodyworkCard('v1', true)
    expect(card.status).toBeNull()
    expect(card.shopOptions).toEqual([{ id: 's1', name: 'ALEJO', phone: null }])
    expect(card.phaseLock).toEqual({
      phaseName: 'Chaperio',
      fieldKeys: ['bodywork.budget'],
    })
  })
})
