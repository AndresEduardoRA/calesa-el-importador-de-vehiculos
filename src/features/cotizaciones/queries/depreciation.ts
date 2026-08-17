import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { isDepreciationScope } from '@/features/configuracion/types'
import type {
  DepreciationEntry,
  DepreciationTables,
} from '@/features/cotizaciones/depreciation'
import type { QuoteDepreciationFactor } from '@/types/database'

/** Las tres variantes, vacías. Base del agrupado y forma mínima garantizada. */
function emptyTables(): DepreciationTables {
  return { usa: [], usa_moto: [], china: [] }
}

/**
 * Los factores de depreciación que alimentan las pills del cotizador, agrupados
 * por variante.
 *
 * `includeInactive` sólo lo usa el editor (`/cotizaciones/depreciacion`), que
 * necesita ver también las filas dadas de baja para poder reactivarlas; el
 * cotizador lee sin él y recibe únicamente las activas. Mismo contrato que
 * `fetchTaxReference`, con la diferencia de que acá no hace falta una variante
 * `.client`: los dos consumidores son Server Components.
 *
 * ⚠ Esto NO decide el resultado de ninguna cotización. El número que entra al
 * cálculo es `state.gasoline_dp_factor`, y queda congelado en el snapshot de
 * cada cotización guardada. Cambiar esta tabla cambia qué se ofrece de acá en
 * adelante, nunca lo ya cotizado.
 */
export async function getDepreciationFactors(
  includeInactive = false,
): Promise<DepreciationTables> {
  const supabase = await createClient()

  const query = supabase.from('quote_depreciation_factors').select('*')

  const { data } = await (includeInactive ? query : query.eq('is_active', true))
    .order('scope')
    .order('sort_order')
    .returns<QuoteDepreciationFactor[]>()

  const tables = emptyTables()
  for (const row of data ?? []) {
    // `scope` viaja como `text` en los tipos generados. Una fila con un scope
    // desconocido se ignora en vez de romper el cotizador: el CHECK de la BD ya
    // impide que exista, y si algún día se agrega una variante, la UI vieja la
    // saltea sola.
    if (!isDepreciationScope(row.scope)) {
      continue
    }
    const entry: DepreciationEntry = { year: row.year, factor: row.factor }
    tables[row.scope].push(entry)
  }

  return tables
}
