import { describe, expect, it } from 'vitest'
import {
  isVehicleType,
  VEHICLE_TYPE_OPTIONS,
  vehicleTypeRules,
} from '@/features/cotizaciones/lib/vehicle-type'

describe('el tipo de vehículo', () => {
  it('las pills salen en el orden de USA, con sus rótulos', () => {
    expect(VEHICLE_TYPE_OPTIONS.map((o) => [o.key, o.label])).toEqual([
      ['moto', 'Moto'],
      ['auto', 'Auto Gasolina'],
      ['usa_chile', 'USA → Chile'],
      ['hybrid', 'Híbrido / Eléctrico'],
    ])
  })

  it('sólo los cuatro tipos son válidos', () => {
    for (const o of VEHICLE_TYPE_OPTIONS) {
      expect(isVehicleType(o.key)).toBe(true)
    }
    expect(isVehicleType('bus')).toBe(false)
    expect(isVehicleType(null)).toBe(false)
    expect(isVehicleType(undefined)).toBe(false)
  })

  it('qué enciende o apaga cada tipo', () => {
    expect(vehicleTypeRules('moto')).toEqual({
      hasDocumentation: false,
      hasHybridExport: false,
      isUsaChile: false,
      isMoto: true,
      hasPolicy: true,
    })
    expect(vehicleTypeRules('auto')).toEqual({
      hasDocumentation: true,
      hasHybridExport: false,
      isUsaChile: false,
      isMoto: false,
      hasPolicy: true,
    })
    expect(vehicleTypeRules('hybrid')).toEqual({
      hasDocumentation: true,
      hasHybridExport: true,
      isUsaChile: false,
      isMoto: false,
      hasPolicy: true,
    })
    expect(vehicleTypeRules('usa_chile')).toEqual({
      hasDocumentation: false,
      hasHybridExport: false,
      isUsaChile: true,
      isMoto: false,
      hasPolicy: false,
    })
  })

  it('una cotización USA vieja sin tipo: sin documentación ni export, con póliza (como siempre)', () => {
    expect(vehicleTypeRules(null)).toEqual({
      hasDocumentation: false,
      hasHybridExport: false,
      isUsaChile: false,
      isMoto: false,
      hasPolicy: true,
    })
  })
})
