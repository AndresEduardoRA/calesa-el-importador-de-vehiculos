import { describe, expect, it } from 'vitest'
import {
  clampCreateCount,
  describeCoverage,
  describeProgress,
  perUnitLabel,
  remainingUnits,
  sortByOrdinal,
} from './quote-units'

describe('lo que la cotización dice de sus unidades', () => {
  it('«Unidades China: 2 de 3»', () => {
    expect(describeProgress(2, 3)).toBe('Unidades China: 2 de 3')
  })

  it('el monto es por unidad: se rotula «por unidad × 3» sólo con más de una', () => {
    expect(perUnitLabel(3)).toBe('por unidad × 3')
    expect(perUnitLabel(2)).toBe('por unidad × 2')
    expect(perUnitLabel(1)).toBeNull()
  })

  it('quien no lee unidades ve lo que cubre la venta', () => {
    expect(describeCoverage(3)).toBe('Esta venta cubre 3 unidades.')
    expect(describeCoverage(1)).toBe('Esta venta cubre 1 unidad.')
  })

  it('faltan = lo que cubre menos lo creado, nunca negativo', () => {
    expect(remainingUnits(3, 2)).toBe(1)
    expect(remainingUnits(3, 3)).toBe(0)
    expect(remainingUnits(1, 4)).toBe(0)
  })

  it('la cantidad a crear va de 1 a lo que falta', () => {
    expect(clampCreateCount(2, 3)).toBe(2)
    expect(clampCreateCount(9, 3)).toBe(3)
    expect(clampCreateCount(0, 3)).toBe(1)
    expect(clampCreateCount(Number.NaN, 3)).toBe(3)
    expect(clampCreateCount(2.7, 3)).toBe(2)
  })

  it('las unidades se listan por su lugar', () => {
    const sorted = sortByOrdinal([
      { id: 'b', stateId: 's', ordinal: { position: 2, total: 2 } },
      { id: 'a', stateId: 's', ordinal: { position: 1, total: 2 } },
    ])
    expect(sorted.map((u) => u.id)).toEqual(['a', 'b'])
  })
})
