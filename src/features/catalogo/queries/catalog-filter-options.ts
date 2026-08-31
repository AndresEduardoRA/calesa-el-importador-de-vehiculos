import 'server-only'

import { createClient } from '@/lib/supabase/server'

const DISTINCT_SCAN_LIMIT = 2000

export interface CatalogFilterOptions {
  brands: string[]
}

/**
 * Opciones del panel de filtros de `/vehiculos?origen=china` que salen de
 * datos y no de un enum: solo `brand`, texto libre. Igual que
 * `vehiculos/queries/vehicle-filter-options.ts`, lee solo esa columna
 * acotada a las filas más recientes en vez de traer todo el catálogo.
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
