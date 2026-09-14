import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { SEARCH_SECTION_SIZE } from '@/features/buscador/lib/search-term'
import type {
  GlobalSearchCatalogVehicle,
  GlobalSearchLead,
  GlobalSearchOfficeVehicle,
  GlobalSearchResult,
  GlobalSearchSection,
  GlobalSearchVehicle,
} from '@/features/buscador/types'

export interface GlobalSearchParams {
  /** Término ya normalizado por `normalizeSearchTerm` (nunca vacío). */
  term: string
  /**
   * Recorta los leads al alcance del que busca. Lo deriva **el servidor** con
   * `getLeadsListScope()`; no viaja desde el browser.
   */
  ownOnly: boolean
  /**
   * Deja ver archivados del catálogo China. Lo deriva **el servidor**, mismo
   * criterio que `ownOnly` (`advisorScopeId == null`); no viaja desde el
   * browser. No es el gate real —eso lo exige `get_my_role()` dentro de la
   * propia RPC—, es solo para que la perspectiva simulada pueda recortar.
   */
  includeInactive: boolean
}

/** Sección vacía, la misma forma para «no hay nada» y para «no consultamos». */
function emptySection<T>(failed: boolean): GlobalSearchSection<T> {
  return { items: [], failed }
}

/**
 * Convierte el resultado de un `Promise.allSettled` en una sección.
 *
 * Un fallo se registra y devuelve vacío: **se falla cerrado**, el mismo criterio
 * que `getLeadIdsByTags` y `getOwnedLeadIds` (patrón `console.error('[dominio]
 * …')`). Nunca se propaga, porque una excepción acá se llevaría puestas las
 * otras tres secciones.
 */
function toSection<T>(
  label: string,
  settled: PromiseSettledResult<{
    data: T[] | null
    error: { message: string } | null
  }>,
): GlobalSearchSection<T> {
  if (settled.status === 'rejected') {
    console.error(`[buscador] ${label}: la consulta lanzó`, settled.reason)
    return emptySection<T>(true)
  }
  if (settled.value.error) {
    console.error(`[buscador] ${label}: `, settled.value.error)
    return emptySection<T>(true)
  }
  return { items: settled.value.data ?? [], failed: false }
}

/**
 * Las cuatro consultas del buscador global, en paralelo y **independientes**.
 *
 * `Promise.allSettled` y no `Promise.all` a propósito, y es el primero de una
 * `queries/` de este repo: con `all`, un fallo del catálogo China se lleva
 * puestos leads y vehículos, que es justo lo que no tiene que pasar en un panel
 * de cuatro secciones. Cada una cae sola.
 *
 * Las cuatro son RPC `SECURITY INVOKER`: la RLS del que llama se evalúa fila
 * por fila y ya devuelve la respuesta acotada. Acá **no se filtra nada** —no
 * hay `.filter()` posterior, no hay recorte en memoria—, porque un recorte
 * después del `limit` haría que «hasta 5» significara cosas distintas según a
 * quién le falten resultados, que es una fuga por existencia.
 *
 * Tampoco hay **ningún** `{ count: 'exact' }`: un contador es simultáneamente el
 * problema de costo y esa misma fuga por existencia.
 *
 * El término va como **parámetro del RPC**, nunca componiendo un `.or()` /
 * `.ilike()` / `.textSearch()`: eso es sintaxis de PostgREST y una coma en el
 * término alteraría el predicado. Por lo mismo acá no hay escapado de
 * comodines — lo hace `search_pattern()` en SQL, donde el término ya es un
 * parámetro ligado.
 */
export async function getGlobalSearchResults({
  term,
  ownOnly,
  includeInactive,
}: GlobalSearchParams): Promise<GlobalSearchResult> {
  const supabase = await createClient()

  const [leads, vehicles, catalogChina, catalogOffice] =
    await Promise.allSettled([
      supabase.rpc('search_leads_scoped', {
        p_q: term,
        p_own_only: ownOnly,
        p_limit: SEARCH_SECTION_SIZE,
      }),
      supabase.rpc('search_vehicles_global', {
        p_q: term,
        p_limit: SEARCH_SECTION_SIZE,
      }),
      supabase.rpc('search_catalog_vehicles', {
        p_q: term,
        p_limit: SEARCH_SECTION_SIZE,
        p_include_inactive: includeInactive,
      }),
      supabase.rpc('search_office_vehicles', {
        p_q: term,
        p_limit: SEARCH_SECTION_SIZE,
      }),
    ])

  return {
    searched: true,
    leads: toSection<GlobalSearchLead>('leads', leads),
    vehicles: toSection<GlobalSearchVehicle>('vehiculos', vehicles),
    catalogChina: toSection<GlobalSearchCatalogVehicle>(
      'catalogo China',
      catalogChina,
    ),
    catalogOffice: toSection<GlobalSearchOfficeVehicle>(
      'catalogo Oficina',
      catalogOffice,
    ),
  }
}

/** Respuesta cuando el término no llegó al piso: no se consultó nada. */
export const EMPTY_GLOBAL_SEARCH: GlobalSearchResult = {
  searched: false,
  leads: emptySection(false),
  vehicles: emptySection(false),
  catalogChina: emptySection(false),
  catalogOffice: emptySection(false),
}
