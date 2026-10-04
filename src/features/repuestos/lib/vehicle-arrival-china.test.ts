import { describe, expect, it } from 'vitest'
import {
  describeArrival,
  toVehicleArrival,
  type VehicleArrivalRow,
} from './vehicle-arrival'

/**
 * C6 (docs/flujos-por-origen.md §3.5): `part_projects_vehicle_status` devuelve el `flow` del vínculo
 * del proyecto. Hermano de `vehicle-arrival.test.ts`, que no se toca: una fila sin `flow` (una
 * fuente vieja, o un proyecto sin vínculo) da el mismo objeto de siempre.
 */

const row = (over: Partial<VehicleArrivalRow> = {}): VehicleArrivalRow => ({
  project_id: 'p1',
  status: 'arrived',
  basis: 'history',
  arrived_on: '2026-03-09',
  eta: null,
  phase_name: 'Llegada',
  ended_in: null,
  ...over,
})

describe('toVehicleArrival — el flujo del vínculo', () => {
  it('trae `flow: china` para una unidad y `flow: usa` para un vehículo', () => {
    expect(toVehicleArrival(row({ flow: 'china' })).flow).toBe('china')
    expect(toVehicleArrival(row({ flow: 'usa' })).flow).toBe('usa')
  })

  it('sin vínculo (null), sin la columna o con un valor desconocido, la propiedad no existe (el objeto de siempre)', () => {
    for (const flow of [null, undefined, 'otro']) {
      const arrival = toVehicleArrival(
        row(flow === undefined ? {} : { flow: flow as string | null }),
      )
      expect('flow' in arrival).toBe(false)
    }
  })

  it('lo demás de la fila no cambia con el flujo: la misma lectura de la fecha y de «terminó sin llegar»', () => {
    const china = toVehicleArrival(row({ flow: 'china' }))
    const usa = toVehicleArrival(row({ flow: 'usa' }))
    const { flow: _c, ...chinaRest } = china
    const { flow: _u, ...usaRest } = usa
    expect(chinaRest).toEqual(usaRest)
    expect(describeArrival(china)).toEqual(describeArrival(usa))
    expect(
      toVehicleArrival(
        row({ flow: 'china', status: 'ended', ended_in: 'Cancelada' }),
      ).endedIn,
    ).toBe('Cancelada')
  })
})
