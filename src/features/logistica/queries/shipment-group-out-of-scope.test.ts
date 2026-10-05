import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('../lib/vehicle-scope', () => ({ getLogisticsReadsAll: vi.fn() }))

import { getLogisticsReadsAll } from '../lib/vehicle-scope'
import type { ShipmentGroupVehicle } from '../types'
import { outOfScopeInCourse } from './shipment-groups'

/**
 * Qué filas en curso de un embarque quien mira ve pero están fuera de su alcance de logística:
 * `logistics.read.all` no tiene ninguna; sin ella se mira, entre los ids del grupo, cuáles están en
 * `logistics_vehicles_scoped`.
 */

function v(id: string, isFinal = false): ShipmentGroupVehicle {
  return {
    entityVehicleId: id,
    vehicleId: id,
    lot: `L-${id}`,
    name: `Auto ${id}`,
    currentStateId: 's',
    currentStateName: 'Embarcado',
    currentStateColor: null,
    containerNumber: null,
    isFinal,
    transport: {
      carrierId: null,
      carrierName: null,
      originPortId: null,
      originPortName: null,
      destinationPortId: null,
      destinationPortName: null,
      departedAt: null,
      eta: null,
    },
  }
}

const inFn = vi.fn()
function fakeSupabase(
  scopedIds: string[],
  error: { message: string } | null = null,
) {
  inFn.mockReset().mockResolvedValue({
    data: scopedIds.map((id) => ({ id })),
    error,
  })
  const select = vi.fn(() => ({ in: inFn }))
  const from = vi.fn(() => ({ select }))
  return { from } as never
}

beforeEach(() => vi.clearAllMocks())

describe('outOfScopeInCourse', () => {
  it('con logistics.read.all no hay nadie fuera de alcance y ni consulta', async () => {
    vi.mocked(getLogisticsReadsAll).mockResolvedValue(true)
    const supabase = fakeSupabase([])
    expect(await outOfScopeInCourse(supabase, [v('a'), v('b')])).toEqual([])
    expect(inFn).not.toHaveBeenCalled()
  })

  it('sin ella, devuelve los en curso que no están en su alcance, acotado a los ids del grupo', async () => {
    vi.mocked(getLogisticsReadsAll).mockResolvedValue(false)
    const supabase = fakeSupabase(['a'])
    expect(await outOfScopeInCourse(supabase, [v('a'), v('b')])).toEqual([
      { id: 'b', name: 'Auto b', lot: 'L-b' },
    ])
    expect(inFn).toHaveBeenCalledWith('id', ['a', 'b'])
  })

  it('un vehículo terminado no traba la edición (la base sólo escribe los en curso): no cuenta', async () => {
    vi.mocked(getLogisticsReadsAll).mockResolvedValue(false)
    const supabase = fakeSupabase([])
    expect(
      await outOfScopeInCourse(supabase, [v('a', false), v('z', true)]),
    ).toEqual([{ id: 'a', name: 'Auto a', lot: 'L-a' }])
    expect(inFn).toHaveBeenCalledWith('id', ['a'])
  })

  it('un error al leer el alcance lanza: un vacío por falla se leería como «todo a tu alcance»', async () => {
    vi.mocked(getLogisticsReadsAll).mockResolvedValue(false)
    const supabase = fakeSupabase([], { message: 'boom' })
    await expect(outOfScopeInCourse(supabase, [v('a')])).rejects.toThrow('boom')
  })
})
