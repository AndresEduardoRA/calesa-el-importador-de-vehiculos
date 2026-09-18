import { describe, expect, it } from 'vitest'
import {
  mapFactorAcrossTables,
  resolveDepreciationTable,
  type DepreciationTables,
} from './depreciation'

const china = [
  { year: 2024, factor: 0.64 },
  { year: 2025, factor: 0.8 },
  { year: 2026, factor: 1.0 },
]

describe('mapFactorAcrossTables', () => {
  it('traslada el factor al año correspondiente en la otra tabla', () => {
    const chinaMoto = [
      { year: 2025, factor: 0.7 },
      { year: 2026, factor: 0.9 },
    ]
    expect(mapFactorAcrossTables(china, chinaMoto, 0.8)).toBe(0.7)
  })

  it('devuelve null (no 0, no fallback posicional) cuando el año existe en src pero no en dst', () => {
    // 2024 sólo tiene factor en `china`, no en `china_moto`.
    const chinaMoto = [{ year: 2025, factor: 0.7 }]
    expect(mapFactorAcrossTables(china, chinaMoto, 0.64)).toBeNull()
  })

  it('devuelve null cuando el factor actual no figura en src', () => {
    expect(
      mapFactorAcrossTables(china, [{ year: 2025, factor: 0.7 }], 0.55),
    ).toBeNull()
  })
})

describe('resolveDepreciationTable', () => {
  const tables: DepreciationTables = {
    usa: [],
    usa_moto: [],
    china,
    china_moto: [],
  }

  it('devuelve la tabla del scope pedido cuando tiene filas', () => {
    expect(resolveDepreciationTable(tables, 'china', 'china')).toBe(china)
  })

  it('cae al scope de respaldo cuando la tabla pedida está vacía (china_moto recién creada)', () => {
    const result = resolveDepreciationTable(tables, 'china_moto', 'china')
    expect(result).toBe(china)
    expect(result.length).toBeGreaterThan(0)
  })
})
