import { describe, expect, it } from 'vitest'

import {
  defaultShowExchangeRatesForSource,
  validateQuoteSetting,
} from './quote-settings'

describe('visibilidad de tipos de cambio por origen', () => {
  const settings = {
    quote_show_exchange_rates_usa: false,
    quote_show_exchange_rates_china: true,
    quote_show_exchange_rates_office: false,
  }

  it('resuelve la columna independiente de cada origen', () => {
    expect(defaultShowExchangeRatesForSource('usa', settings)).toBe(false)
    expect(defaultShowExchangeRatesForSource('china', settings)).toBe(true)
    expect(defaultShowExchangeRatesForSource('office', settings)).toBe(false)
  })

  it.each([
    'quote_show_exchange_rates_usa',
    'quote_show_exchange_rates_china',
    'quote_show_exchange_rates_office',
  ])('valida %s como booleano', (key) => {
    expect(validateQuoteSetting(key, true)).toBeNull()
    expect(validateQuoteSetting(key, 'true')).toBe('Valor booleano inválido')
  })
})
