import { describe, expect, it } from 'vitest'
import {
  resolveVehicleModalMode,
  resolveVehicleSaveMode,
} from './vehicle-save-mode'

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

describe('resolveVehicleModalMode', () => {
  it('datos importados sin vehículo previo: es una importación nueva', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: true, vehicleId: undefined }),
    ).toBe('import-create')
  })

  it('datos importados sobre un vehículo que ya existía: es una actualización, no una edición a mano', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: true, vehicleId: 'abc-123' }),
    ).toBe('import-update')
  })

  it('sin datos importados y sin vehículo: es un alta manual', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: false, vehicleId: null }),
    ).toBe('manual-create')
  })

  it('sin datos importados y con vehículo: es una edición manual', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: false, vehicleId: 'abc-123' }),
    ).toBe('manual-edit')
  })

  it('un vehicleId vacío no convierte una importación en actualización', () => {
    expect(
      resolveVehicleModalMode({ hasScrapedData: true, vehicleId: '' }),
    ).toBe('import-create')
  })
})
