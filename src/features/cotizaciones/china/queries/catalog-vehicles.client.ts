import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type {
  CatalogBodyStyle,
  CatalogDrivetrain,
  CatalogFuelType,
  TransmissionType,
} from '@/types/database'

export const CATALOG_VEHICLES_PAGE_SIZE = 10

/** Portada: solo la imagen de menor `sort_order` por vehículo (sin N+1). */
const SELECT = '*, images:catalog_vehicle_images(url)'

export interface CatalogVehiclesResult {
  rows: CatalogVehicleCard[]
  total: number
}

/**
 * Página del catálogo China para el selector del cotizador (drawer Catálogo),
 * mismo patrón que `fetchQuoteLeads`: búsqueda, filtro, orden y paginación
 * server-side (`count: 'exact'` + `.range()`) en vez de traer la tabla completa.
 *
 * Semántica heredada de la lista en memoria que reemplaza:
 *   · Solo ítems activos, salvo `includeInactive`.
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
  brands,
  yearMin,
  yearMax,
  fuelTypes,
  drivetrains,
  transmissions,
  bodyStyles,
  condition,
  page,
  includeInactive = false,
}: {
  q?: string | undefined
  categoryId?: string | undefined
  /** Ficha técnica: los siete criterios de `/vehiculos?origen=china`, todos
   * opcionales y ANDeados sobre lo que produzca `q`/`categoryId`. */
  brands?: string[] | undefined
  yearMin?: number | undefined
  yearMax?: number | undefined
  fuelTypes?: CatalogFuelType[] | undefined
  drivetrains?: CatalogDrivetrain[] | undefined
  transmissions?: TransmissionType[] | undefined
  bodyStyles?: CatalogBodyStyle[] | undefined
  condition?: string | undefined
  page: number
  includeInactive?: boolean
}): Promise<CatalogVehiclesResult> {
  const supabase = createClient()

  // `page` sale de estado local que se resetea por props: saneamos igual que
  // `fetchQuoteLeads` para no producir un offset negativo.
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const from = (safePage - 1) * CATALOG_VEHICLES_PAGE_SIZE
  const to = from + CATALOG_VEHICLES_PAGE_SIZE - 1
  const term = q?.trim() ?? ''

  let query = supabase
    .from('catalog_vehicles')
    .select(SELECT, { count: 'exact' })
    .order('sort_order')
    .order('description')
    .order('id')
    .order('sort_order', { referencedTable: 'catalog_vehicle_images' })
    .limit(1, { referencedTable: 'catalog_vehicle_images' })

  if (!includeInactive) {
    query = query.eq('is_active', true)
  }

  if (term) {
    const pattern = quoteFilterValue(`%${escapeLikePattern(term)}%`)
    query = query.or(`description.ilike.${pattern},model.ilike.${pattern}`)
  } else if (categoryId) {
    query = query.eq('category_id', categoryId)
  }

  // Ficha técnica: sin filtro no se agrega cláusula (pasan filas con NULL
  // incluidas); con filtro, `.in()`/`.eq()`/`.gte()`/`.lte()` ya excluyen
  // NULL por semántica de Postgres, sin código extra.
  if (brands && brands.length > 0) {
    query = query.in('brand', brands)
  }
  if (yearMin != null) {
    query = query.gte('year', yearMin)
  }
  if (yearMax != null) {
    query = query.lte('year', yearMax)
  }
  if (fuelTypes && fuelTypes.length > 0) {
    query = query.in('fuel_type', fuelTypes)
  }
  if (drivetrains && drivetrains.length > 0) {
    query = query.in('drivetrain', drivetrains)
  }
  if (transmissions && transmissions.length > 0) {
    query = query.in('transmission', transmissions)
  }
  if (bodyStyles && bodyStyles.length > 0) {
    query = query.in('body_style', bodyStyles)
  }
  if (condition) {
    query = query.eq('condition', condition)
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
