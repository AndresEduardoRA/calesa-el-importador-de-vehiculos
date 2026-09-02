import { describe, expect, it } from 'vitest'
import { resolveVehicleSaveMode } from './vehicle-save-mode'

describe('resolveVehicleSaveMode', () => {
  it('sin vehicleId (undefined) decide crear uno nuevo', () => {
    expect(resolveVehicleSaveMode(undefined)).toBe('create')
  })

  it('con vehicleId null decide crear uno nuevo', () => {
    expect(resolveVehicleSaveMode(null)).toBe('create')
  })

  it('con vehicleId vacío decide crear: un id vacío no cuenta como "existe"', () => {
    expect(resolveVehicleSaveMode('')).toBe('create')
  })

  it('con un vehicleId concreto decide actualizar ese vehículo', () => {
    expect(resolveVehicleSaveMode('abc-123')).toBe('update')
  })
})
