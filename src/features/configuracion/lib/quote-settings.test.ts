import { describe, expect, it } from 'vitest'

import {
  exchangeModeVisibilityForSource,
  visibleExchangeModesForSource,
  validateQuoteSetting,
} from './quote-settings'

describe('opciones del selector de cambio por origen', () => {
  const settings = {
    quote_show_exchange_mode_official_usa: true,
    quote_show_exchange_mode_blue_usa: false,
    quote_show_exchange_mode_unified_usa: true,
    quote_show_exchange_mode_both_usa: false,
    quote_show_exchange_mode_official_china: false,
    quote_show_exchange_mode_blue_china: true,
    quote_show_exchange_mode_unified_china: false,
    quote_show_exchange_mode_both_china: true,
    quote_show_exchange_mode_official_office: false,
    quote_show_exchange_mode_blue_office: false,
    quote_show_exchange_mode_unified_office: true,
    quote_show_exchange_mode_both_office: true,
  }

  it('resuelve cada modo independientemente para cada origen', () => {
    expect(exchangeModeVisibilityForSource('usa', settings)).toEqual({
      official: true,
      blue: false,
      unified: true,
      both: false,
    })
    expect(exchangeModeVisibilityForSource('china', settings)).toEqual({
      official: false,
      blue: true,
      unified: false,
      both: true,
    })
    expect(exchangeModeVisibilityForSource('office', settings)).toEqual({
      official: false,
      blue: false,
      unified: true,
      both: true,
    })
  })

  it('conserva el orden propio del selector de cada origen', () => {
    expect(visibleExchangeModesForSource('usa', settings)).toEqual([
      'official',
      'unified',
    ])
    expect(visibleExchangeModesForSource('china', settings)).toEqual([
      'blue',
      'both',
    ])
  })

  it.each(Object.keys(settings))('valida %s como booleano', (key) => {
    expect(validateQuoteSetting(key, true)).toBeNull()
    expect(validateQuoteSetting(key, 'true')).toBe('Valor booleano inválido')
  })
})
