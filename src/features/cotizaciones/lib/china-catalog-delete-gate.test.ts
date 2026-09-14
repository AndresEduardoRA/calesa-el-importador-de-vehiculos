import { describe, expect, it } from 'vitest'
import { chinaCatalogVehicleDeleteGate } from '@/features/cotizaciones/lib/china-catalog-delete-gate'

describe('chinaCatalogVehicleDeleteGate', () => {
  it('no bloquea sin cotizaciones', () => {
    expect(chinaCatalogVehicleDeleteGate([])).toEqual({
      blocked: false,
      reason: null,
      orphanCount: 0,
    })
  })

  it('no bloquea con solo preliminares, y las cuenta como huérfanas', () => {
    const result = chinaCatalogVehicleDeleteGate([
      { kind: 'preliminary', office_vehicle_id: null },
      { kind: 'preliminary', office_vehicle_id: null },
    ])
    expect(result.blocked).toBe(false)
    expect(result.reason).toBeNull()
    expect(result.orphanCount).toBe(2)
  })

  it('una preliminar con office_vehicle_id vinculado no cuenta como huérfana', () => {
    const result = chinaCatalogVehicleDeleteGate([
      { kind: 'preliminary', office_vehicle_id: 'ov-1' },
    ])
    expect(result.blocked).toBe(false)
    expect(result.orphanCount).toBe(0)
  })

  it('bloquea con una final sin office_vehicle_id', () => {
    const result = chinaCatalogVehicleDeleteGate([
      { kind: 'final', office_vehicle_id: null },
    ])
    expect(result.blocked).toBe(true)
    expect(result.reason).toMatch(/cotización final/)
  })

  it('una final CON office_vehicle_id no bloquea — el CHECK sigue satisfecho por el lado de office_vehicle_id', () => {
    const result = chinaCatalogVehicleDeleteGate([
      { kind: 'final', office_vehicle_id: 'ov-1' },
    ])
    expect(result.blocked).toBe(false)
    expect(result.reason).toBeNull()
    expect(result.orphanCount).toBe(0)
  })

  it('bloquea si hay una final sin office_vehicle_id entre varias preliminares', () => {
    const result = chinaCatalogVehicleDeleteGate([
      { kind: 'preliminary', office_vehicle_id: null },
      { kind: 'final', office_vehicle_id: null },
      { kind: 'preliminary', office_vehicle_id: 'ov-1' },
    ])
    expect(result.blocked).toBe(true)
  })

  it('cero cotizaciones queda reflejado como orphanCount 0, sin ruido', () => {
    const result = chinaCatalogVehicleDeleteGate([])
    expect(result.orphanCount).toBe(0)
  })
})
