import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { getProjectVehicleContainer } from './project-container'

/**
 * El contenedor al que viajaría un repuesto del proyecto (H9): el de la fila de transporte del
 * vehículo (USA) o de la unidad (China), por la RLS de quien mira, recortado; `null` si no hay.
 */

function fakeSupabase(rows: {
  vehicle_transport?: { container_number: string | null } | null
  china_unit_transport?: { container_number: string | null } | null
  error?: { message: string }
}) {
  const calls: { table: string; column: string; value: string }[] = []
  const from = vi.fn((table: 'vehicle_transport' | 'china_unit_transport') => ({
    select: vi.fn(() => ({
      eq: vi.fn((column: string, value: string) => {
        calls.push({ table, column, value })
        return {
          maybeSingle: () =>
            Promise.resolve(
              rows.error
                ? { data: null, error: rows.error }
                : { data: rows[table] ?? null, error: null },
            ),
        }
      }),
    })),
  }))
  return { client: { from } as never, from, calls }
}

describe('getProjectVehicleContainer', () => {
  it('USA: lee vehicle_transport por el vehículo del proyecto y lo devuelve recortado', async () => {
    const fake = fakeSupabase({
      vehicle_transport: { container_number: '  MSKU123 ' },
    })
    const out = await getProjectVehicleContainer(fake.client, {
      vehicleId: 'v1',
      chinaUnitId: null,
    })
    expect(out).toBe('MSKU123')
    expect(fake.calls).toEqual([
      { table: 'vehicle_transport', column: 'vehicle_id', value: 'v1' },
    ])
  })

  it('China: lee china_unit_transport por la unidad vinculada', async () => {
    const fake = fakeSupabase({
      china_unit_transport: { container_number: 'CHN9' },
    })
    const out = await getProjectVehicleContainer(fake.client, {
      vehicleId: null,
      chinaUnitId: 'u1',
    })
    expect(out).toBe('CHN9')
    expect(fake.calls).toEqual([
      { table: 'china_unit_transport', column: 'unit_id', value: 'u1' },
    ])
  })

  it('sin fila (sin transporte cargado, o un vehículo en la papelera que la RLS esconde) o con el contenedor vacío: ninguno', async () => {
    expect(
      await getProjectVehicleContainer(fakeSupabase({}).client, {
        vehicleId: 'v1',
        chinaUnitId: null,
      }),
    ).toBeNull()
    expect(
      await getProjectVehicleContainer(
        fakeSupabase({ vehicle_transport: { container_number: '   ' } }).client,
        { vehicleId: 'v1', chinaUnitId: null },
      ),
    ).toBeNull()
  })

  it('un proyecto sin vehículo del sistema (externo, venta suelta) no consulta nada', async () => {
    const fake = fakeSupabase({})
    const out = await getProjectVehicleContainer(fake.client, {
      vehicleId: null,
      chinaUnitId: null,
    })
    expect(out).toBeNull()
    expect(fake.from).not.toHaveBeenCalled()
  })

  it('un error de lectura lanza, no se disfraza de «ninguno»', async () => {
    const fake = fakeSupabase({ error: { message: 'boom' } })
    await expect(
      getProjectVehicleContainer(fake.client, {
        vehicleId: 'v1',
        chinaUnitId: null,
      }),
    ).rejects.toThrow(/boom/)
  })
})
