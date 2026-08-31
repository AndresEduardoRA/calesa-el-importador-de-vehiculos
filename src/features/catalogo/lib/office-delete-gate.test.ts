import { describe, expect, it } from 'vitest'
import { officeVehicleDeleteGate } from '@/features/catalogo/lib/office-delete-gate'

describe('officeVehicleDeleteGate', () => {
  it('no bloquea sin cotizaciones', () => {
    expect(officeVehicleDeleteGate([])).toEqual({
      blocked: false,
      reason: null,
    })
  })

  it('no bloquea con solo cotizaciones preliminares', () => {
    const result = officeVehicleDeleteGate([
      { kind: 'preliminary', status: 'active' },
      { kind: 'preliminary', status: 'active' },
    ])
    expect(result.blocked).toBe(false)
    expect(result.reason).toBeNull()
  })

  it('bloquea con una final activa', () => {
    const result = officeVehicleDeleteGate([
      { kind: 'final', status: 'active' },
    ])
    expect(result.blocked).toBe(true)
    expect(result.reason).toMatch(/cotización final/)
  })

  it('bloquea con una final invalidada — el caso que un criterio tipo getSoldVehicleInfo (status=active) dejaría pasar', () => {
    const result = officeVehicleDeleteGate([
      { kind: 'final', status: 'invalidated' },
    ])
    expect(result.blocked).toBe(true)
    expect(result.reason).not.toBeNull()
  })

  it('bloquea si hay una final entre varias de otro tipo/estado', () => {
    const result = officeVehicleDeleteGate([
      { kind: 'preliminary', status: 'active' },
      { kind: 'final', status: 'invalidated' },
      { kind: 'preliminary', status: 'invalidated' },
    ])
    expect(result.blocked).toBe(true)
  })
})
