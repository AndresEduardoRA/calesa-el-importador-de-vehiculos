import { describe, expect, it } from 'vitest'

import {
  engineOfficialDollar,
  EXCHANGE_MODE_VALUES,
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
    quote_show_exchange_mode_official_dealer: false,
    quote_show_exchange_mode_blue_dealer: true,
    quote_show_exchange_mode_unified_dealer: false,
    quote_show_exchange_mode_both_dealer: false,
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
    expect(exchangeModeVisibilityForSource('dealer', settings)).toEqual({
      official: false,
      blue: true,
      unified: false,
      both: false,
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

describe('engineOfficialDollar — el oficial que ve el motor', () => {
  const rates = { official_dollar: 11.84, blue_dollar: 12.3 }

  it('unificado: un solo dólar, el paralelo', () => {
    expect(engineOfficialDollar('unified', rates)).toBe(12.3)
  })

  it.each(['official', 'blue', 'both'] as const)(
    '%s: el oficial real llega intacto',
    (mode) => {
      expect(engineOfficialDollar(mode, rates)).toBe(11.84)
    },
  )

  it('cubre los cuatro modos y sólo unified cambia el valor', () => {
    const changed = EXCHANGE_MODE_VALUES.filter(
      (m) => engineOfficialDollar(m, rates) !== rates.official_dollar,
    )
    expect(changed).toEqual(['unified'])
  })

  it('con los dos dólares iguales no cambia nada en ningún modo', () => {
    for (const mode of EXCHANGE_MODE_VALUES) {
      expect(
        engineOfficialDollar(mode, { official_dollar: 12, blue_dollar: 12 }),
      ).toBe(12)
    }
  })
})
