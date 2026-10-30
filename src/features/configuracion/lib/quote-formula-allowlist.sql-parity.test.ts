import { describe, expect, it } from 'vitest'

import { sqlFunction } from '../../../../test/sql-parity/catalog'

import {
  CHINA_FORMULA_KEYS,
  DEALER_FORMULA_KEYS,
  OFFICE_FORMULA_KEYS,
  USA_FORMULA_KEYS,
} from './quote-formula'

/**
 * `validate_quote_formula_params` es el candado real de qué claves entran a la
 * fórmula de cada origen: lo llaman las RPC `SECURITY DEFINER` de borrador y
 * publicación, y PostgREST las expone al navegador. `*_FORMULA_KEYS`
 * (`quote-formula.ts`) es el feedback rápido del editor y el vocabulario de
 * `readFormulaParams`. Si divergen, o el editor ofrece una clave que la base
 * rechaza al guardar, o la base acepta una que ningún motor lee.
 *
 * Hasta Compra directa USA (20261030120000) el `else` de la allowlist caía en
 * Oficina (array vacío): un origen nuevo sin su rama no daba error, rechazaba
 * todo en silencio. Ahora cada origen tiene su `when` y este test los fija.
 *
 * Lee el catálogo congelado (`test/sql-parity/schema-snapshot.json`).
 */

const KEYS_BY_SOURCE = {
  usa: USA_FORMULA_KEYS,
  china: CHINA_FORMULA_KEYS,
  office: OFFICE_FORMULA_KEYS,
  dealer: DEALER_FORMULA_KEYS,
} as const

/** Las claves del `when '<origen>' then array[...]` de la allowlist. */
function sqlAllowlist(src: string, source: string): string[] {
  const match = src.match(
    new RegExp(`when '${source}' then array\\[([^\\]]*)\\]`),
  )
  if (match == null) {
    throw new Error(
      `No hay rama «when '${source}' then array[...]» en validate_quote_formula_params. ¿Cambió la forma de la allowlist?`,
    )
  }
  return [...(match[1] ?? '').matchAll(/'([a-z0-9_]+)'/g)].map(
    (m) => m[1] as string,
  )
}

describe('validate_quote_formula_params en sync con *_FORMULA_KEYS', () => {
  const { src } = sqlFunction('validate_quote_formula_params')

  it.each(Object.entries(KEYS_BY_SOURCE))(
    '%s: la allowlist SQL es exactamente el conjunto de TypeScript',
    (source, keys) => {
      expect(new Set(sqlAllowlist(src, source))).toEqual(new Set(keys))
    },
  )

  it('el guard de origen admite exactamente los cuatro orígenes', () => {
    const match = src.match(/p_source not in \(([^)]*)\)/)
    expect(match).not.toBeNull()
    const sources = [...(match?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map(
      (m) => m[1],
    )
    expect(new Set(sources)).toEqual(new Set(Object.keys(KEYS_BY_SOURCE)))
  })
})
