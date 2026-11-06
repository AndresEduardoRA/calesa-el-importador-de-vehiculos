import { describe, expect, it } from 'vitest'
import { dealerPriceMatches } from '@/features/catalogo/lib/dealer-filters'

const both = { newUsd: 30000, usedUsd: 15000 }
const onlyNew = { newUsd: 30000, usedUsd: null }
const onlyUsed = { newUsd: null, usedUsd: 15000 }
const none = { newUsd: null, usedUsd: null }

describe('dealerPriceMatches: contra qué precio se compara el rango', () => {
  it('sin condición, el rango se cumple si cualquiera de los dos precios cae adentro', () => {
    const f = { min: 10000, max: 20000, condition: null }
    expect(dealerPriceMatches(both, f)).toBe(true) // el usado entra
    expect(dealerPriceMatches(onlyNew, f)).toBe(false)
    expect(dealerPriceMatches(onlyUsed, f)).toBe(true)
    expect(
      dealerPriceMatches(both, { min: 25000, max: 35000, condition: null }),
    ).toBe(true) // el nuevo entra
  })

  it('con «nuevo» mira sólo el precio nuevo, y la ficha tiene que tenerlo', () => {
    const f = { min: 10000, max: 20000, condition: 'new' as const }
    expect(dealerPriceMatches(both, f)).toBe(false) // el usado entraría, pero no cuenta
    expect(
      dealerPriceMatches(both, { min: 25000, max: 35000, condition: 'new' }),
    ).toBe(true)
    expect(
      dealerPriceMatches(onlyUsed, { min: null, max: null, condition: 'new' }),
    ).toBe(false)
    expect(
      dealerPriceMatches(onlyNew, { min: null, max: null, condition: 'new' }),
    ).toBe(true)
  })

  it('con «usado» mira sólo el precio usado, y la ficha tiene que tenerlo', () => {
    expect(
      dealerPriceMatches(both, { min: 25000, max: 35000, condition: 'used' }),
    ).toBe(false)
    expect(
      dealerPriceMatches(both, { min: 10000, max: 20000, condition: 'used' }),
    ).toBe(true)
    expect(
      dealerPriceMatches(onlyNew, { min: null, max: null, condition: 'used' }),
    ).toBe(false)
  })

  it('los bordes entran; un rango abierto de un lado sólo mira el otro', () => {
    expect(
      dealerPriceMatches(onlyNew, { min: 30000, max: 30000, condition: null }),
    ).toBe(true)
    expect(
      dealerPriceMatches(onlyNew, {
        min: 30000.01,
        max: null,
        condition: null,
      }),
    ).toBe(false)
    expect(
      dealerPriceMatches(onlyNew, { min: null, max: 30000, condition: null }),
    ).toBe(true)
    expect(
      dealerPriceMatches(onlyNew, {
        min: null,
        max: 29999.99,
        condition: null,
      }),
    ).toBe(false)
  })

  it('sin precio nunca entra en un rango; sin rango ni condición, todo pasa', () => {
    expect(
      dealerPriceMatches(none, { min: 0, max: null, condition: null }),
    ).toBe(false)
    expect(
      dealerPriceMatches(none, { min: null, max: 1_000_000, condition: null }),
    ).toBe(false)
    expect(
      dealerPriceMatches(none, { min: null, max: null, condition: null }),
    ).toBe(true)
  })
})
