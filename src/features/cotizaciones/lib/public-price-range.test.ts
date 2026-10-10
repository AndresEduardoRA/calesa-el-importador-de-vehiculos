import { describe, expect, it } from 'vitest'
import { computePublicPriceRange } from './public-price-range'

describe('computePublicPriceRange', () => {
  it('redondea con la grilla chica (< 10.000, escalón 100)', () => {
    expect(computePublicPriceRange(5000, 0.15)).toEqual({
      from: 5000,
      to: 5800,
    })
  })

  it('base justo en 10.000: ya usa la grilla mediana (escalón 500), no la chica', () => {
    // gridStep(10_000) = 500 porque la condición es `< 10_000`, no `<= 10_000`.
    expect(computePublicPriceRange(10000, 0.15)).toEqual({
      from: 10000,
      to: 11500,
    })
  })

  it('base justo en 30.000: ya usa la grilla grande (escalón 1.000), no la mediana', () => {
    expect(computePublicPriceRange(30000, 0.15)).toEqual({
      from: 30000,
      to: 35000,
    })
  })

  it('holgura 0 con una base ya alineada a la grilla: rango de ancho cero, no null', () => {
    // 12.000 es múltiplo de 500 (su escalón, por estar en [10k, 30k)).
    expect(computePublicPriceRange(12000, 0)).toEqual({
      from: 12000,
      to: 12000,
    })
  })

  it('cada extremo se redondea con SU PROPIA magnitud, no la de la base', () => {
    // Base en la grilla chica (100) cuyo techo con holgura cruza a la mediana (500).
    // base=9500, holgura=0.10 -> techo = 10450, que ya cae en [10k,30k) => escalón 500.
    expect(computePublicPriceRange(9500, 0.1)).toEqual({
      from: 9500,
      // floor(9500/100)*100 = 9500 (from usa escalón 100, magnitud de la base)
      // techo bruto = 10450 -> gridStep(10450) = 500 -> ceil(10450/500)*500 = 10500
      to: 10500,
    })
  })

  it('base 0: sin base, no se estima nada, y nunca se escribe 0', () => {
    expect(computePublicPriceRange(0, 0.15)).toBeNull()
  })

  it('base negativa: mismo resultado que base 0, nunca un rango negativo', () => {
    expect(computePublicPriceRange(-500, 0.15)).toBeNull()
  })

  it('holgura negativa es inválida', () => {
    expect(computePublicPriceRange(5000, -0.1)).toBeNull()
  })

  it('base o holgura no finitas', () => {
    expect(computePublicPriceRange(NaN, 0.15)).toBeNull()
    expect(computePublicPriceRange(5000, NaN)).toBeNull()
    expect(computePublicPriceRange(Infinity, 0.15)).toBeNull()
  })

  it('invariante: desde <= la base que lo generó (el ancla es el piso)', () => {
    for (const base of [1234, 9999, 10001, 29999, 30001, 123456]) {
      const range = computePublicPriceRange(base, 0.15)
      expect(range).not.toBeNull()
      expect(range!.from).toBeLessThanOrEqual(base)
      expect(range!.to).toBeGreaterThanOrEqual(base)
    }
  })

  describe('holgura 0 = precio único', () => {
    // Una base por banda de la grilla (escalón 100 / 500 / 1.000), ninguna
    // alineada: con el código anterior `hasta` quedaba un escalón arriba.
    it.each([
      [9950, 9900],
      [14730, 14500],
      [41200, 41000],
    ])('base %i → desde == hasta == %i', (base, expected) => {
      expect(computePublicPriceRange(base, 0)).toEqual({
        from: expected,
        to: expected,
      })
    })

    it('el Bs es de un solo valor: hasta × blue == desde × blue', () => {
      const blue = 9.3
      const range = computePublicPriceRange(14730, 0)!
      expect(Math.round(range.to * blue * 100)).toBe(
        Math.round(range.from * blue * 100),
      )
    })

    it('desde es el piso redondeado, no la base exacta', () => {
      const range = computePublicPriceRange(14730, 0)!
      expect(range.from).not.toBe(14730)
      expect(range.from).toBeLessThanOrEqual(14730)
    })
  })

  describe('holgura > 0: sin cambios', () => {
    it.each([
      [9950, { from: 9900, to: 11500 }],
      [14730, { from: 14500, to: 17000 }],
      [41200, { from: 41000, to: 48000 }],
    ])('base %i con 0,15', (base, expected) => {
      expect(computePublicPriceRange(base, 0.15)).toEqual(expected)
    })

    it('hasta >= desde siempre, para cualquier holgura de 0 a 1', () => {
      for (const base of [1234, 9950, 14730, 29999, 41200, 123456]) {
        for (const slack of [0, 0.01, 0.05, 0.15, 0.5, 1]) {
          const range = computePublicPriceRange(base, slack)
          expect(range).not.toBeNull()
          expect(range!.to).toBeGreaterThanOrEqual(range!.from)
        }
      }
    })

    it('una holgura chica ya separa desde y hasta (0 es el único caso especial)', () => {
      const range = computePublicPriceRange(14730, 0.01)!
      expect(range.to).toBeGreaterThan(range.from)
    })
  })
})
