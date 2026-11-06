import { describe, expect, it } from 'vitest'
import {
  dealerHasBothPrices,
  dealerPriceFor,
  dealerPriceOptions,
  isDealerPriceCondition,
} from '@/features/catalogo/lib/dealer-prices'

const both = { dealer_price_new_usd: 45000, dealer_price_used_usd: 38000 }
const onlyNew = { dealer_price_new_usd: 45000, dealer_price_used_usd: null }
const onlyUsed = { dealer_price_new_usd: null, dealer_price_used_usd: 38000 }
const none = { dealer_price_new_usd: null, dealer_price_used_usd: null }

describe('dealerPriceOptions', () => {
  it('lista los precios que hay, nuevo primero', () => {
    expect(dealerPriceOptions(both)).toEqual([
      { condition: 'new', price: 45000 },
      { condition: 'used', price: 38000 },
    ])
    expect(dealerPriceOptions(onlyUsed)).toEqual([
      { condition: 'used', price: 38000 },
    ])
    expect(dealerPriceOptions(none)).toEqual([])
  })
  it('sólo con los dos hay que elegir', () => {
    expect(dealerHasBothPrices(both)).toBe(true)
    expect(dealerHasBothPrices(onlyNew)).toBe(false)
    expect(dealerHasBothPrices(none)).toBe(false)
  })
})

describe('dealerPriceFor', () => {
  it('con los dos, el de la condición pedida', () => {
    expect(dealerPriceFor(both, 'used')).toEqual({
      condition: 'used',
      price: 38000,
    })
    expect(dealerPriceFor(both, 'new')).toEqual({
      condition: 'new',
      price: 45000,
    })
  })
  it('con los dos y sin condición, ninguno: la pantalla no elige por el asesor', () => {
    expect(dealerPriceFor(both, null)).toBeNull()
    expect(dealerPriceFor(both, undefined)).toBeNull()
  })
  it('con uno, ese, sin importar la condición pedida', () => {
    expect(dealerPriceFor(onlyNew, null)).toEqual({
      condition: 'new',
      price: 45000,
    })
    expect(dealerPriceFor(onlyUsed, 'new')).toEqual({
      condition: 'used',
      price: 38000,
    })
  })
  it('sin precios, ninguno', () => {
    expect(dealerPriceFor(none, 'new')).toBeNull()
  })
})

describe('isDealerPriceCondition', () => {
  it('sólo new y used', () => {
    expect(isDealerPriceCondition('new')).toBe(true)
    expect(isDealerPriceCondition('used')).toBe(true)
    expect(isDealerPriceCondition('Nuevo')).toBe(false)
    expect(isDealerPriceCondition(null)).toBe(false)
  })
})
