import { describe, expect, it } from 'vitest'
import {
  CHINA_FIELD_META,
  CHINA_FORMULA_KEYS,
  DEALER_FIELD_META,
  DEALER_FORMULA_KEYS,
  USA_FIELD_META,
  USA_FORMULA_KEYS,
  isVersionedQuoteSetting,
} from '@/features/configuracion/lib/quote-formula'

describe('USA_FIELD_META', () => {
  it('tiene una descripción no vacía para cada parámetro de USA_FORMULA_KEYS', () => {
    for (const key of USA_FORMULA_KEYS) {
      expect(USA_FIELD_META[key].description.trim().length).toBeGreaterThan(0)
    }
  })

  it('no tiene claves de más ni de menos respecto a USA_FORMULA_KEYS', () => {
    expect(Object.keys(USA_FIELD_META).sort()).toEqual(
      [...USA_FORMULA_KEYS].sort(),
    )
  })
})

describe('CHINA_FIELD_META', () => {
  it('tiene una descripción no vacía para cada parámetro de CHINA_FORMULA_KEYS', () => {
    for (const key of CHINA_FORMULA_KEYS) {
      expect(CHINA_FIELD_META[key].description.trim().length).toBeGreaterThan(0)
    }
  })

  it('no tiene claves de más ni de menos respecto a CHINA_FORMULA_KEYS', () => {
    expect(Object.keys(CHINA_FIELD_META).sort()).toEqual(
      [...CHINA_FORMULA_KEYS].sort(),
    )
  })
})

describe('DEALER_FIELD_META', () => {
  it('tiene una descripción no vacía para cada parámetro de DEALER_FORMULA_KEYS', () => {
    for (const key of DEALER_FORMULA_KEYS) {
      expect(DEALER_FIELD_META[key].description.trim().length).toBeGreaterThan(
        0,
      )
    }
  })

  it('no tiene claves de más ni de menos respecto a DEALER_FORMULA_KEYS', () => {
    expect(Object.keys(DEALER_FIELD_META).sort()).toEqual(
      [...DEALER_FORMULA_KEYS].sort(),
    )
  })

  it('las ocho claves propias de dealer son versionadas (no van a update_quote_constants)', () => {
    for (const key of DEALER_FORMULA_KEYS) {
      expect(isVersionedQuoteSetting(key)).toBe(true)
    }
    expect(isVersionedQuoteSetting('quote_exchange_mode_dealer')).toBe(false)
    expect(isVersionedQuoteSetting('quote_show_bob_dealer')).toBe(false)
  })
})
