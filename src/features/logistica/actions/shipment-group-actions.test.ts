import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import {
  applyShipmentGroupArrival,
  prorateShipmentGroupFreight,
  saveShipmentGroupTransport,
  setVehicleShipmentReference,
} from './shipment-group-actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

const VEHICLE = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const STATE = '33333333-3333-4333-8333-333333333333'

const user = {
  getClaims: vi
    .fn()
    .mockResolvedValue({ data: { claims: { sub: 'user-1' } }, error: null }),
}

beforeEach(() => {
  vi.mocked(mockedCreateClient).mockReset()
})

describe('meter o sacar un vehículo de un embarque = su referencia de embarque', () => {
  it('meter es un upsert de SÓLO la referencia (recortada) sobre vehicle_transport', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    vi.mocked(mockedCreateClient).mockResolvedValue({
      auth: user,
      from: vi.fn(() => ({ upsert })),
    } as unknown as FakeSupabase)

    const res = await setVehicleShipmentReference({
      vehicleId: VEHICLE,
      reference: '  BK-1 ',
    })

    expect(res).toEqual({ ok: true })
    expect(upsert).toHaveBeenCalledWith(
      { vehicle_id: VEHICLE, booking_reference: 'BK-1', updated_by: 'user-1' },
      { onConflict: 'vehicle_id' },
    )
  })

  it('sacar vacía la referencia de la fila que existe; no crea una fila vacía', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const update = vi.fn().mockReturnValue({ eq })
    vi.mocked(mockedCreateClient).mockResolvedValue({
      auth: user,
      from: vi.fn(() => ({ update })),
    } as unknown as FakeSupabase)

    const res = await setVehicleShipmentReference({
      vehicleId: VEHICLE,
      reference: null,
    })

    expect(res).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith({
      booking_reference: null,
      updated_by: 'user-1',
    })
    expect(eq).toHaveBeenCalledWith('vehicle_id', VEHICLE)
  })

  it('el rechazo de la base (H9: fase sin asignación) llega entero', async () => {
    const message =
      'El vehículo «Civic» (lote 1) está en «En subasta», una fase donde no se asigna contenedor: no se puede poner la referencia (booking / BL).'
    vi.mocked(mockedCreateClient).mockResolvedValue({
      auth: user,
      from: vi.fn(() => ({
        upsert: vi
          .fn()
          .mockResolvedValue({ error: { code: '23514', message } }),
      })),
    } as unknown as FakeSupabase)

    const res = await setVehicleShipmentReference({
      vehicleId: VEHICLE,
      reference: 'BK-1',
    })
    expect(res).toEqual({ error: message })
  })

  it('una referencia vacía o un id que no es UUID no llegan a la base', async () => {
    expect(
      await setVehicleShipmentReference({
        vehicleId: VEHICLE,
        reference: '  ',
      }),
    ).toHaveProperty('error')
    expect(
      await setVehicleShipmentReference({ vehicleId: 'x', reference: 'BK' }),
    ).toHaveProperty('error')
    expect(mockedCreateClient).not.toHaveBeenCalled()
  })
})

describe('editar el transporte del embarque entero', () => {
  it('llama a set_vehicle_shipment_transport con la clave del PT409 tal cual', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null })
    vi.mocked(mockedCreateClient).mockResolvedValue({
      rpc,
    } as unknown as FakeSupabase)
    const expected = '2026-10-05 08:28:22.773334+00'

    const res = await saveShipmentGroupTransport({
      reference: ' BK-1 ',
      patch: { eta: '2026-10-20' },
      expectedUpdatedAt: expected,
    })

    expect(res).toEqual({ ok: true, written: 2 })
    expect(rpc).toHaveBeenCalledWith('set_vehicle_shipment_transport', {
      p_reference: 'BK-1',
      p_patch: { eta: '2026-10-20' },
      p_expected_updated_at: expected,
    })
  })

  it('un PT409 vuelve con conflict: true', async () => {
    vi.mocked(mockedCreateClient).mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: 'PT409', message: 'El embarque "BK-1" cambió…' },
      }),
    } as unknown as FakeSupabase)

    const res = await saveShipmentGroupTransport({
      reference: 'BK-1',
      patch: { eta: '2026-10-20' },
      expectedUpdatedAt: '2026-10-05T08:28:22.773334+00:00',
    })
    expect(res).toMatchObject({ conflict: true })
  })

  it('la referencia o el contenedor no viajan: el cambio no es válido', async () => {
    const res = await saveShipmentGroupTransport({
      reference: 'BK-1',
      patch: { booking_reference: 'otra' } as never,
      expectedUpdatedAt: '2026-10-05T08:28:22Z',
    })
    expect(res).toHaveProperty('error')
    expect(mockedCreateClient).not.toHaveBeenCalled()
  })
})

describe('el prorrateo de flete del embarque', () => {
  const fields = {
    expenseCategoryId: 'cat-1',
    contactCompanyId: 'company-1',
    currency: 'usd' as const,
    exchangeRateApplied: null,
    expenseDate: '2026-10-05',
    targetTotal: 300,
  }

  function fake(members: { vehicle_id: string; booking_reference: string }[]) {
    const insert = vi.fn().mockResolvedValue({ error: null })
    vi.mocked(mockedCreateClient).mockResolvedValue({
      auth: user,
      from: vi.fn((table: string) => {
        if (table === 'vehicle_transport') {
          return {
            select: () => ({
              in: vi.fn().mockResolvedValue({ data: members, error: null }),
            }),
          }
        }
        if (table === 'vehicle_expenses') {
          return { insert }
        }
        throw new Error(`Tabla inesperada: ${table}`)
      }),
    } as unknown as FakeSupabase)
    return insert
  }

  it('firma cada gasto con la nota del embarque', async () => {
    const insert = fake([
      { vehicle_id: VEHICLE, booking_reference: 'bk-1 ' },
      { vehicle_id: OTHER, booking_reference: 'BK-1' },
    ])
    const res = await prorateShipmentGroupFreight('BK-1', fields, [
      { vehicleId: VEHICLE, amount: 100 },
      { vehicleId: OTHER, amount: 200 },
    ])
    expect(res).toEqual({ ok: true })
    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({
        vehicle_id: VEHICLE,
        notes:
          'Prorrateo de flete del embarque BK-1 (total USD 300.00 entre 2 vehículo(s)).',
      }),
      expect.objectContaining({ vehicle_id: OTHER, amount: 200 }),
    ])
  })

  it('si un vehículo ya no está en el embarque, no registra nada', async () => {
    const insert = fake([{ vehicle_id: VEHICLE, booking_reference: 'BK-1' }])
    const res = await prorateShipmentGroupFreight('BK-1', fields, [
      { vehicleId: VEHICLE, amount: 100 },
      { vehicleId: OTHER, amount: 200 },
    ])
    expect(res).toHaveProperty('error')
    expect(insert).not.toHaveBeenCalled()
  })
})

describe('«Marcar llegó» mueve de fase por change_vehicle_state', () => {
  it('uno por uno, con la nota del embarque si no se escribió otra, y frena al que otro movió', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    vi.mocked(mockedCreateClient).mockResolvedValue({
      from: vi.fn(() => ({
        select: () => ({
          in: vi.fn().mockResolvedValue({
            data: [
              {
                id: VEHICLE,
                current_state_id: STATE,
                current_state: { name: 'Embarcado' },
              },
              {
                id: OTHER,
                current_state_id: 'movido',
                current_state: { name: 'Arribado' },
              },
            ],
            error: null,
          }),
        }),
      })),
      rpc,
    } as unknown as FakeSupabase)

    const rows = await applyShipmentGroupArrival(
      'BK-1',
      [
        { id: VEHICLE, lot: '1', name: 'Civic', fromStateId: STATE },
        { id: OTHER, lot: '2', name: 'Golf', fromStateId: STATE },
      ],
      'destino',
      null,
    )

    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('change_vehicle_state', {
      p_vehicle_id: VEHICLE,
      p_to_state_id: 'destino',
      p_note: expect.stringMatching(
        /^Llegó en el embarque BK-1, \d{2}\/\d{2}\/\d{4}$/,
      ),
    })
    expect(rows.map((r) => r.ok)).toEqual([true, false])
  })
})
