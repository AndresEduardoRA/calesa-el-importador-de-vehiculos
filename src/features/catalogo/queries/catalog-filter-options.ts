import 'server-only'

import { createClient } from '@/lib/supabase/server'

const DISTINCT_SCAN_LIMIT = 2000

export interface CatalogFilterOptions {
  brands: string[]
}

/**
 * Opciones del panel de filtros de `/vehiculos?origen=china` que salen de
 * datos y no de un enum: solo `brand`, texto libre. Lee esa columna de las
 * filas más recientes en vez de traer todo el catálogo; es el patrón que
 * `vehiculos/queries/vehicle-filter-options.ts` dejó el 2026-10-30 (pide 2000
 * contra un `max_rows` de 1000: una marca que sólo tengan filas viejas no
 * aparece). Anotado en docs/DECISIONES.md, sin arreglar: el arreglo es el
 * mismo que allá, `vehicle_filter_facets()` sobre `catalog_vehicles.brand`.
 */
export async function getCatalogFilterOptions(): Promise<CatalogFilterOptions> {
  const supabase = await createClient()

  const { data } = await supabase
    .from('catalog_vehicles')
    .select('brand')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(DISTINCT_SCAN_LIMIT)

  const brands = new Set<string>()
  for (const row of data ?? []) {
    addClean(brands, row.brand)
  }

  return { brands: sorted(brands) }
}

function addClean(set: Set<string>, value: string | null) {
  const v = value?.trim()
  if (v) {
    set.add(v)
  }
}

function sorted(set: Set<string>): string[] {
  return [...set].sort((a, b) => a.localeCompare(b, 'es'))
}
