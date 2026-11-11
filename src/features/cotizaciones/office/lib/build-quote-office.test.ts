import { describe, expect, it } from 'vitest'
import {
  computeOfficeQuote,
  officeDisplayBob,
  officeDisplayRate,
  officeQuoteRow,
  type OfficeComputed,
  type OfficeInputs,
} from './build-quote-office'

const BASE_INPUTS: OfficeInputs = {
  agreed_price_usd: 10000,
  discount_usd: 500,
  blue_dollar: 12.6,
  official_dollar: 12.26,
}

describe('computeOfficeQuote', () => {
  it('total_usd = precio acordado - descuento, y total_usd_blue es siempre el mismo número', () => {
    const c = computeOfficeQuote(BASE_INPUTS)
    expect(c.subtotal_usd).toBe(10000)
    expect(c.discount_usd).toBe(500)
    expect(c.total_usd).toBe(9500) // 10000 - 500
    expect(c.total_usd_blue).toBe(c.total_usd)
    expect(c.total_bob).toBe(119700) // 9500 * 12.6
  })

  it('descuento negativo se acota a 0', () => {
    const c = computeOfficeQuote({ ...BASE_INPUTS, discount_usd: -100 })
    expect(c.discount_usd).toBe(0)
    expect(c.total_usd).toBe(10000)
  })

  it('descuento mayor al precio acordado se acota al subtotal completo (total en 0, nunca negativo)', () => {
    const c = computeOfficeQuote({ ...BASE_INPUTS, discount_usd: 20000 })
    expect(c.discount_usd).toBe(10000)
    expect(c.total_usd).toBe(0)
    expect(c.total_usd_blue).toBe(0)
  })
})

describe('officeDisplayRate — las 4 opciones + null/undefined', () => {
  const rates = { blue_dollar: 12.6, official_dollar: 12.26 }

  it('"official" devuelve official_dollar', () => {
    expect(officeDisplayRate('official', rates)).toBe(12.26)
  })

  it('"blue" devuelve blue_dollar', () => {
    expect(officeDisplayRate('blue', rates)).toBe(12.6)
  })

  it('"both" devuelve blue_dollar (Oficina no tiene un total oficial separado)', () => {
    expect(officeDisplayRate('both', rates)).toBe(12.6)
  })

  it('"unified" devuelve blue_dollar — mismo comportamiento que "blue"/"both", sin duplicar ninguna columna', () => {
    expect(officeDisplayRate('unified', rates)).toBe(12.6)
  })

  it('null y undefined caen al mismo lado que "both"/"unified"', () => {
    expect(officeDisplayRate(null, rates)).toBe(12.6)
    expect(officeDisplayRate(undefined, rates)).toBe(12.6)
  })
})

describe('officeDisplayBob', () => {
  it('redondea totalUsd * rate', () => {
    expect(officeDisplayBob(9500, 12.6)).toBe(119700)
    expect(officeDisplayBob(9500, 12.26)).toBe(116470)
  })
})

describe('officeQuoteRow — exchange_mode', () => {
  it('los cuatro modos persisten los mismos computed_*: Oficina es un solo precio y el modo sólo se presenta', () => {
    const computed: OfficeComputed = computeOfficeQuote(BASE_INPUTS)
    const { exchange_mode: _base, ...reference } = officeQuoteRow(
      BASE_INPUTS,
      computed,
      { exchange_mode: 'blue' },
    )
    for (const mode of ['official', 'blue', 'unified', 'both'] as const) {
      const { exchange_mode, ...rest } = officeQuoteRow(BASE_INPUTS, computed, {
        exchange_mode: mode,
      })
      expect(exchange_mode).toBe(mode)
      expect(rest).toEqual(reference)
    }
  })

  it('"unified" no cambia ningún computed_*: persiste igual que "blue", solo cambia exchange_mode', () => {
    const computed: OfficeComputed = computeOfficeQuote(BASE_INPUTS)
    const blueRow = officeQuoteRow(BASE_INPUTS, computed, {
      exchange_mode: 'blue',
    })
    const unifiedRow = officeQuoteRow(BASE_INPUTS, computed, {
      exchange_mode: 'unified',
    })

    const { exchange_mode: blueMode, ...blueRest } = blueRow
    const { exchange_mode: unifiedMode, ...unifiedRest } = unifiedRow

    expect(blueMode).toBe('blue')
    expect(unifiedMode).toBe('unified')
    expect(unifiedRest).toEqual(blueRest)
  })

  it('sin links.exchange_mode, la fila persiste null', () => {
    const computed = computeOfficeQuote(BASE_INPUTS)
    const row = officeQuoteRow(BASE_INPUTS, computed)
    expect(row.exchange_mode).toBeNull()
  })
})
