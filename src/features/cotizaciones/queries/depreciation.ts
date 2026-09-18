import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  isDepreciationScope,
  type DepreciationScope,
} from '@/features/configuracion/types'
import type {
  DepreciationEntry,
  DepreciationTables,
} from '@/features/cotizaciones/depreciation'
import type { QuoteDepreciationFactor } from '@/types/database'

/** Las filas de la tabla, agrupadas por variante, en su forma cruda de BD. */
export type DepreciationFactorRows = Record<
  DepreciationScope,
  QuoteDepreciationFactor[]
>

/** Las cuatro variantes, vacías. Base del agrupado y forma mínima garantizada. */
function emptyGroups<T>(): Record<DepreciationScope, T[]> {
  return { usa: [], usa_moto: [], china: [], china_moto: [] }
}

/**
 * Un solo `select` a `quote_depreciation_factors`, agrupado por `scope`.
 *
 * `includeInactive` sólo lo usa el editor (`DepreciationModal`, dentro del
 * cotizador), que necesita ver también las filas dadas de baja para poder
 * reactivarlas; las pills del wizard leen sin él y reciben únicamente las
 * activas. Mismo contrato que `fetchTaxReference`.
 */
async function fetchGroupedRows(
  includeInactive: boolean,
): Promise<DepreciationFactorRows> {
  const supabase = await createClient()

  const query = supabase.from('quote_depreciation_factors').select('*')

  const { data } = await (includeInactive ? query : query.eq('is_active', true))
    .order('scope')
    .order('sort_order')
    .returns<QuoteDepreciationFactor[]>()

  const groups = emptyGroups<QuoteDepreciationFactor>()
  for (const row of data ?? []) {
    // `scope` viaja como `text` en los tipos generados. Una fila con un scope
    // desconocido se ignora en vez de romper al llamador: el CHECK de la BD ya
    // impide que exista, y si algún día se agrega una variante, la UI vieja la
    // saltea sola.
    if (!isDepreciationScope(row.scope)) {
      continue
    }
    groups[row.scope].push(row)
  }
  return groups
}

/**
 * Los factores de depreciación que alimentan las pills del cotizador, agrupados
 * por variante y reducidos a `{ year, factor }` — lo único que el wizard
 * necesita.
 *
 * ⚠ Esto NO decide el resultado de ninguna cotización. El número que entra al
 * cálculo es `state.gasoline_dp_factor`, y queda congelado en el snapshot de
 * cada cotización guardada. Cambiar esta tabla cambia qué se ofrece de acá en
 * adelante, nunca lo ya cotizado.
 */
export async function getDepreciationFactors(
  includeInactive = false,
): Promise<DepreciationTables> {
  const groups = await fetchGroupedRows(includeInactive)
  const tables = emptyGroups<DepreciationEntry>()
  for (const scope of Object.keys(groups) as DepreciationScope[]) {
    tables[scope] = groups[scope].map((row) => ({
      year: row.year,
      factor: row.factor,
    }))
  }
  return tables
}

/**
 * Las filas completas (con `id`, `sort_order`, `is_active`…), agrupadas por
 * variante. Consumidor: `DepreciationModal`, que necesita el `id` de cada
 * fila para editarla o darla de baja — a diferencia de las pills del wizard,
 * que solo pintan y no mutan nada.
 */
export async function getDepreciationFactorRows(
  includeInactive = false,
): Promise<DepreciationFactorRows> {
  return fetchGroupedRows(includeInactive)
}
