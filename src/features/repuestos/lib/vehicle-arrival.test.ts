import { describe, expect, it } from 'vitest'
import {
  describeArrival,
  toVehicleArrival,
  type VehicleArrival,
} from './vehicle-arrival'

const base: VehicleArrival = {
  status: 'pending',
  basis: 'history',
  arrivedOn: null,
  eta: null,
  phaseName: 'En patio',
}

describe('toVehicleArrival', () => {
  it('traduce la fila de la base', () => {
    expect(
      toVehicleArrival({
        project_id: 'p',
        status: 'arrived',
        basis: 'history',
        arrived_on: '2026-09-12',
        eta: '2026-09-20',
        phase_name: 'En patio',
      }),
    ).toEqual({
      status: 'arrived',
      basis: 'history',
      arrivedOn: '2026-09-12',
      eta: '2026-09-20',
      phaseName: 'En patio',
    })
  })

  it('un status o un basis desconocido no rompe: pending e history', () => {
    const a = toVehicleArrival({
      project_id: 'p',
      status: 'otra-cosa',
      basis: '??',
      arrived_on: null,
      eta: null,
      phase_name: null,
    })
    expect(a.status).toBe('pending')
    expect(a.basis).toBe('history')
  })
})

describe('describeArrival', () => {
  it('con fecha: «Llegó dd/mm/aaaa», sin estimada', () => {
    expect(
      describeArrival({
        ...base,
        status: 'arrived',
        arrivedOn: '2026-09-12',
        eta: '2026-09-20',
      }),
    ).toEqual({
      label: 'Llegó 12/09/2026',
      etaLabel: null,
      tone: 'done',
      arrived: true,
    })
  })

  it('«pasó, sin fecha registrada»: llegó, pero no se inventa una fecha', () => {
    const d = describeArrival({ ...base, status: 'passed' })
    expect(d.label).toBe('Pasó, sin fecha registrada')
    expect(d.arrived).toBe(true)
  })

  it('pendiente: la estimada se muestra aparte', () => {
    const d = describeArrival({ ...base, eta: '2026-09-20' })
    expect(d.label).toBe('Aún no llegó')
    expect(d.etaLabel).toBe('Estimada 20/09/2026')
    expect(d.arrived).toBe(false)
  })

  it('manual sin fecha: no dice «aún no llegó» (no se sabe)', () => {
    expect(
      describeArrival({ ...base, basis: 'manual', phaseName: null }).label,
    ).toBe('Sin fecha de llegada')
  })

  it('sin fase marcada: se dice, para que se sepa dónde arreglarlo', () => {
    const d = describeArrival({
      ...base,
      status: 'unconfigured',
      phaseName: null,
    })
    expect(d.label).toBe('Sin fase de llegada marcada')
    expect(d.tone).toBe('muted')
  })
})
