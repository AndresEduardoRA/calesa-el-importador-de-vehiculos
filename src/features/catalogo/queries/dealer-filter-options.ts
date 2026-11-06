import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  cleanFacetValues,
  type DealerFilterFacets,
} from '@/features/catalogo/lib/dealer-filters'

/**
 * Las opciones de los filtros de texto de la lista dealer (marca, modelo, dealer,
 * ubicación y color), de `dealer_filter_facets()` (migración 20261105138000): los
 * valores distintos de TODAS las fichas, recorridos por saltos sobre sus índices, en
 * una sola fila (sin traer fichas: nada que PostgREST pueda cortar en 1000). La
 * función devuelve los valores crudos; recortar, descartar vacíos y ordenar en
 * español es de `cleanFacetValues`.
 *
 * `null` = no se pudo leer. **No se traga ni se toma por «no hay»**: la consola dice
 * por qué y el panel sale sin esos grupos (como `getVehicleFilterOptions`), y
 * `parseDealerFilters` no aplica los filtros de texto que el panel no puede mostrar.
 */
export async function getDealerFilterOptions(): Promise<DealerFilterFacets | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('dealer_filter_facets').single()
  if (error || !data) {
    console.error(
      'getDealerFilterOptions:',
      error?.message ?? 'la función no devolvió fila',
    )
    return null
  }
  return {
    brands: cleanFacetValues(data.brands),
    models: cleanFacetValues(data.models),
    dealers: cleanFacetValues(data.dealers),
    locations: cleanFacetValues(data.locations),
    colors: cleanFacetValues(data.colors),
  }
}
