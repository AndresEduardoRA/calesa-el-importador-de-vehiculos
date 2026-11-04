import { describe, expect, it } from 'vitest'
import type { DepreciationTables } from '@/features/cotizaciones/depreciation'
import { dealerVehicleTypeChange } from '@/features/cotizaciones/dealer/lib/dealer-vehicle-type'
import type { VehicleType } from '@/features/cotizaciones/usa/types'

/**
 * Las pills de tipo de vehículo del cotizador dealer: lo que cambia en el estado
 * al elegir otra. Es el `selectVehicleType` del cotizador USA.
 */

const DEPRECIATION: DepreciationTables = {
  usa: [
    { year: 2026, factor: 1 },
    { year: 2025, factor: 0.9 },
    { year: 2024, factor: 0.8 },
  ],
  usa_moto: [
    { year: 2026, factor: 30 },
    { year: 2025, factor: 25 },
    { year: 2024, factor: 20 },
  ],
  china: [],
  china_moto: [],
}

const CTX = {
  depreciation: DEPRECIATION,
  documentationDefault: 700,
  hybridExportDefaults: { 20: 1200, 40: 600 },
}

function from(type: VehicleType, gasoline_dp_factor = 0.9) {
  return { vehicle_type: type, gasoline_dp_factor }
}

describe('dealerVehicleTypeChange', () => {
  it('Híbrido / Eléctrico: documentación y export con el default de cada contenedor', () => {
    expect(dealerVehicleTypeChange(from('auto'), 'hybrid', CTX)).toEqual({
      vehicle_type: 'hybrid',
      gasoline_dp_factor: 0.9,
      documentation: 700,
      hybrid_export_20: 1200,
      hybrid_export_40: 600,
    })
  })

  it('Auto Gasolina: documentación sí, export apagado en las dos versiones', () => {
    expect(dealerVehicleTypeChange(from('hybrid'), 'auto', CTX)).toEqual({
      vehicle_type: 'auto',
      gasoline_dp_factor: 0.9,
      documentation: 700,
      hybrid_export_20: null,
      hybrid_export_40: null,
    })
  })

  it('Moto y USA → Chile: sin documentación ni export', () => {
    for (const type of ['moto', 'usa_chile'] as const) {
      const change = dealerVehicleTypeChange(from('hybrid', 25), type, CTX)
      expect(change.documentation, type).toBe(0)
      expect(change.hybrid_export_20, type).toBeNull()
      expect(change.hybrid_export_40, type).toBeNull()
    }
  })

  describe('el factor DP viaja por año entre las dos tablas', () => {
    it('no-moto → Moto: 0,9 (2025) pasa a 25', () => {
      expect(
        dealerVehicleTypeChange(from('auto', 0.9), 'moto', CTX)
          .gasoline_dp_factor,
      ).toBe(25)
    })

    it('Moto → no-moto: 20 (2024) pasa a 0,8, también hacia USA → Chile', () => {
      for (const next of ['auto', 'hybrid', 'usa_chile'] as const) {
        expect(
          dealerVehicleTypeChange(from('moto', 20), next, CTX)
            .gasoline_dp_factor,
          next,
        ).toBe(0.8)
      }
    })

    it('un factor que no figura en la tabla se conserva: lo escrito a mano no se pisa', () => {
      expect(
        dealerVehicleTypeChange(from('auto', 0.77), 'moto', CTX)
          .gasoline_dp_factor,
      ).toBe(0.77)
      expect(
        dealerVehicleTypeChange(from('moto', 17), 'auto', CTX)
          .gasoline_dp_factor,
      ).toBe(17)
    })

    it('entre dos tipos del mismo lado de la tabla no se toca', () => {
      expect(
        dealerVehicleTypeChange(from('auto', 0.9), 'hybrid', CTX)
          .gasoline_dp_factor,
      ).toBe(0.9)
      expect(
        dealerVehicleTypeChange(from('auto', 0.9), 'usa_chile', CTX)
          .gasoline_dp_factor,
      ).toBe(0.9)
    })

    it('con la tabla de destino vacía conserva el valor, no lo pone en 0', () => {
      const sinMoto = {
        ...CTX,
        depreciation: { ...DEPRECIATION, usa_moto: [] },
      }
      expect(
        dealerVehicleTypeChange(from('auto', 0.9), 'moto', sinMoto)
          .gasoline_dp_factor,
      ).toBe(0.9)
    })
  })
})
