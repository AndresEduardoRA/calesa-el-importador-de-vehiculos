import { describe, expect, it } from 'vitest'

import { sqlCheckConstraint } from '../../../../test/sql-parity/catalog'

import {
  QUOTE_LABEL_MAX_LENGTH,
  QUOTE_LABEL_MIN_LENGTH,
  validateQuoteSetting,
} from './quote-settings'

const LABEL_CHECKS = [
  'app_settings_quote_label_official_chk',
  'app_settings_quote_label_blue_chk',
  'app_settings_quote_label_unified_chk',
  'app_settings_quote_label_customs_chk',
] as const

/**
 * Extrae el mínimo/máximo de la forma canónica de Postgres. Aunque la
 * migración escribe `BETWEEN`, `pg_get_constraintdef` lo deparsea como
 * `>= 1 AND <= 40`.
 */
function checkBounds(definition: string): [number, number] {
  const min = definition.match(/>=\s*([0-9]+)/)
  const max = definition.match(/<=\s*([0-9]+)/)
  if (!min || !max) {
    throw new Error(
      `No se encontró el rango de largo en el CHECK: ${definition}`,
    )
  }
  return [Number(min[1]), Number(max[1])]
}

describe('nombres de tipos de dólar: validación TS en sync con SQL', () => {
  it.each(LABEL_CHECKS)('%s usa el mismo mínimo/máximo', (checkName) => {
    const { definition } = sqlCheckConstraint(checkName)
    expect(checkBounds(definition)).toEqual([
      QUOTE_LABEL_MIN_LENGTH,
      QUOTE_LABEL_MAX_LENGTH,
    ])
    expect(definition).toMatch(/btrim/i)
  })

  it('rechaza vacío, espacios y nombres demasiado largos', () => {
    expect(validateQuoteSetting('quote_label_blue', '')).toBe(
      'El nombre no puede estar vacío',
    )
    expect(validateQuoteSetting('quote_label_blue', '   ')).toBe(
      'El nombre no puede estar vacío',
    )
    expect(
      validateQuoteSetting(
        'quote_label_blue',
        'x'.repeat(QUOTE_LABEL_MAX_LENGTH + 1),
      ),
    ).toBe(
      `El nombre no puede superar los ${QUOTE_LABEL_MAX_LENGTH} caracteres`,
    )
  })

  it('no convierte la igualdad de nombres en una restricción', () => {
    expect(validateQuoteSetting('quote_label_official', 'Libre')).toBeNull()
    expect(validateQuoteSetting('quote_label_blue', 'Libre')).toBeNull()
  })
})
