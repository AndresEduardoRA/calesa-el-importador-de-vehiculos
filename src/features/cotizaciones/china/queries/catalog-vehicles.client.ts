import { createClient } from '@/lib/supabase/client'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

export const CATALOG_VEHICLES_PAGE_SIZE = 10

/** Portada: solo la imagen de menor `sort_order` por vehículo (sin N+1). */
const SELECT = '*, images:catalog_vehicle_images(url)'

export interface CatalogVehiclesResult {
  rows: CatalogVehicleCard[]
  total: number
}

/**
 * Caracteres que rompen la sintaxis de filtros de PostgREST dentro de `or()`
 * (separador de condiciones, agrupación y comodín). El término es libre, así que
 * se neutralizan antes de armar el filtro.
 */
function sanitizeTerm(term: string) {
  return term.replace(/[,()*\\%]/g, ' ').trim()
}

/**
 * Página del catálogo China para el selector del cotizador (drawer Catálogo),
 * mismo patrón que `fetchQuoteLeads`: búsqueda, filtro, orden y paginación
 * server-side (`count: 'exact'` + `.range()`) en vez de traer la tabla completa.
 *
 * Semántica heredada de la lista en memoria que reemplaza:
 *   · Solo ítems activos.
 *   · Con término de búsqueda se busca en TODO el catálogo (descripción y
 *     modelo) ignorando la categoría; sin término, se filtra por categoría.
 *   · Orden `sort_order` → `description`, con desempate estable por `id`
 *     (imprescindible al paginar por offset).
 *
 * RLS: bajo la sesión del usuario en el browser.
 */
export async function fetchCatalogVehicles({
  q,
  categoryId,
  page,
}: {
  q?: string | undefined
  categoryId?: string | undefined
  page: number
}): Promise<CatalogVehiclesResult> {
  const supabase = createClient()

  // `page` sale de estado local que se resetea por props: saneamos igual que
  // `fetchQuoteLeads` para no producir un offset negativo.
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const from = (safePage - 1) * CATALOG_VEHICLES_PAGE_SIZE
  const to = from + CATALOG_VEHICLES_PAGE_SIZE - 1
  const term = sanitizeTerm(q?.trim() ?? '')

  let query = supabase
    .from('catalog_vehicles')
    .select(SELECT, { count: 'exact' })
    .eq('is_active', true)
    .order('sort_order')
    .order('description')
    .order('id')
    .order('sort_order', { referencedTable: 'catalog_vehicle_images' })
    .limit(1, { referencedTable: 'catalog_vehicle_images' })

  if (term) {
    query = query.or(`description.ilike.%${term}%,model.ilike.%${term}%`)
  } else if (categoryId) {
    query = query.eq('category_id', categoryId)
  }

  const { data, count, error } = await query
    .range(from, to)
    .returns<CatalogVehicleCard[]>()

  if (error) {
    // Sin esto, un fallo de RLS o de tipos se ve igual que "no hay resultados".
    throw new Error(`No se pudo cargar el catálogo: ${error.message}`)
  }

  return {
    rows: data ?? [],
    total: count ?? 0,
  }
}

/**
 * Un ítem del catálogo por id, para hidratar el vehículo vinculado cuando no
 * está en la página visible (p. ej. llega por `?catalog_vehicle_id=`).
 * A propósito **sin** filtro `is_active`: si se desactivó, el vínculo de la
 * cotización debe seguir mostrándose.
 */
export async function fetchCatalogVehicleById(
  id: string,
): Promise<CatalogVehicleCard | null> {
  const supabase = createClient()

  const { data, error } = await supabase
    .from('catalog_vehicles')
    .select(SELECT)
    .eq('id', id)
    .order('sort_order', { referencedTable: 'catalog_vehicle_images' })
    .limit(1, { referencedTable: 'catalog_vehicle_images' })
    .maybeSingle<CatalogVehicleCard>()

  if (error) {
    throw new Error(`No se pudo cargar el vehículo: ${error.message}`)
  }

  return data ?? null
}
