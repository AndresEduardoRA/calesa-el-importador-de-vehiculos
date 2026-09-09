import { describe, expect, it } from 'vitest'
import { deriveShipmentSteps } from './shipment-journey'

const BASE = {
  createdAt: '2026-07-24T00:00:00Z',
  departureAt: null,
  arrivedAt: null,
}

describe('deriveShipmentSteps', () => {
  it('planned: solo el primer paso en curso, el resto pendiente', () => {
    const steps = deriveShipmentSteps({ ...BASE, status: 'planned' })
    expect(steps.map((s) => s.status)).toEqual([
      'en_curso',
      'pendiente',
      'pendiente',
      'pendiente',
    ])
    expect(steps[0]?.at).toBe(BASE.createdAt)
  })

  it('in_transit: zarpó queda en curso con su fecha, arribó y cerrado pendientes', () => {
    const steps = deriveShipmentSteps({
      ...BASE,
      status: 'in_transit',
      departureAt: '2026-08-17T00:00:00Z',
    })
    expect(steps.map((s) => s.status)).toEqual([
      'completo',
      'en_curso',
      'pendiente',
      'pendiente',
    ])
    expect(steps[1]?.at).toBe('2026-08-17T00:00:00Z')
  })

  it('arrived: los tres primeros completos/en curso, cerrado pendiente', () => {
    const steps = deriveShipmentSteps({
      ...BASE,
      status: 'arrived',
      departureAt: '2026-08-17T00:00:00Z',
      arrivedAt: '2026-09-07T00:00:00Z',
    })
    expect(steps.map((s) => s.status)).toEqual([
      'completo',
      'completo',
      'en_curso',
      'pendiente',
    ])
  })

  it('closed: el último paso queda en curso, nunca completo', () => {
    const steps = deriveShipmentSteps({
      ...BASE,
      status: 'closed',
      departureAt: '2026-06-20T00:00:00Z',
      arrivedAt: '2026-07-15T00:00:00Z',
    })
    expect(steps.map((s) => s.status)).toEqual([
      'completo',
      'completo',
      'completo',
      'en_curso',
    ])
    expect(steps[3]?.at).toBeNull()
  })
})
