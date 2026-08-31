import { describe, expect, it } from 'vitest'
import {
  CHINA_FIELD_META,
  CHINA_FORMULA_KEYS,
  USA_FIELD_META,
  USA_FORMULA_KEYS,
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
