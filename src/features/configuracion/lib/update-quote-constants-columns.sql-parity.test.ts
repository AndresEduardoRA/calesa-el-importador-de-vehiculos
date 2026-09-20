import { describe, expect, it } from 'vitest'

import { sqlFunction } from '../../../../test/sql-parity/catalog'

import { QUOTE_SETTING_TYPES } from './quote-settings'
import { isVersionedQuoteSetting } from './quote-formula'

/**
 * `update_quote_constants` es `SECURITY DEFINER` y `PostgREST` lo expone al
 * navegador: es el candado real, y `QUOTE_SETTING_TYPES`/`isVersionedQuoteSetting`
 * (TypeScript) son sólo el feedback rápido de `updateQuoteSetting`. Se rompió
 * TRES veces (docs/DECISIONES.md 2026-09-20) por la misma causa: `CREATE OR
 * REPLACE FUNCTION` en plpgsql no valida columnas al crear — el cuerpo es
 * texto opaco hasta que corre el `UPDATE` de adentro — así que un
 * `CREATE OR REPLACE` copiado de un cuerpo viejo (una migración cuyo único
 * propósito era otra cosa, ej. sumar `quote_china_deconsolidation` al
 * allowlist de fórmulas) aplicaba sin error y sólo explotaba en producción, al
 * ejecutar el RPC de verdad.
 *
 * Este test fija ese cuerpo contra `QUOTE_SETTING_TYPES`: el RPC tiene que
 * asignar EXACTAMENTE las columnas que `isVersionedQuoteSetting` marca
 * `false` (tipo de cambio no versionado + presentación por origen) y ninguna
 * otra — ni una de las 28 versionadas (que gobierna
 * `quote_formula_save_draft`/`quote_formula_publish`, nunca este RPC), ni una
 * columna que ya no existe.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de
 * `test/sql-parity/catalog.ts`.
 */

/** Los nombres de columna que el `UPDATE … SET` del RPC asigna con
 * `coalesce(...)` — la forma que usan las 8 columnas no versionadas. Un
 * `= algo-que-no-es-coalesce` (como `updated_by = auth.uid()`) no matchea. */
function extractCoalescedColumns(src: string): string[] {
  const matches = [...src.matchAll(/(\w+)\s*=\s*coalesce\(/g)]
  if (matches.length === 0) {
    throw new Error(
      'No se pudo extraer ninguna columna con coalesce(...) del cuerpo de update_quote_constants. ¿Cambió la forma del UPDATE?',
    )
  }
  return matches.map((m) => m[1] as string)
}

describe('update_quote_constants asigna exactamente las columnas no versionadas', () => {
  it('el UPDATE coincide con QUOTE_SETTING_TYPES \\ isVersionedQuoteSetting', () => {
    const { src } = sqlFunction('update_quote_constants')
    const sqlColumns = new Set(extractCoalescedColumns(src))

    const expected = new Set(
      Object.keys(QUOTE_SETTING_TYPES).filter(
        (key) => !isVersionedQuoteSetting(key),
      ),
    )

    expect(sqlColumns).toEqual(expected)
  })
})
