import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/utils'
import {
  parseQuoteFilters,
  type QuoteFilters,
} from '@/features/cotizaciones/lib/quotes-filters'
import { QUOTE_DETAIL_SELECT } from '@/features/cotizaciones/queries/quote-select'
import type { FilterSearchParams } from '@/lib/filter-params'
import {
  FALLBACK_QUOTE_PRESENTATION_SETTINGS,
  quotePresentationSettings,
  type QuotePresentationSettings,
} from '@/features/configuracion/lib/quote-settings'
import type { QuoteDetail } from '@/features/cotizaciones/types'

export const QUOTES_LIST_PAGE_SIZE = 20
export const QUOTES_SEARCH_CAP = 500
/**
 * Cuántas cotizaciones escanea el paso de colapsado. Es más alto que el tope
 * de la búsqueda libre porque ahí se traen filas completas y aquí solo tres
 * columnas: el coste por fila es una fracción.
 */
export const QUOTES_COLLAPSE_SCAN_CAP = 2000

// Use leads directly (same RLS as leads_safe) to avoid PostgREST view-cache
// ambiguity after the leads_safe view was recreated by the migration.
//
// El SELECT completo vive en `quote-select.ts` porque lo comparte el historial
// de cotizaciones de un lead: ambas superficies abren el mismo drawer.
const SELECT = QUOTE_DETAIL_SELECT

/**
 * Proyección mínima para el paso de colapsado: solo lo necesario para saber
 * qué cotización es la más reciente de cada vehículo. Tipada como `string`
 * (y no como literal) para que el builder resultante sea del mismo tipo que
 * el del SELECT completo.
 */
const LIGHT_SELECT: string = 'id, vehicle_id, created_at'

interface QuoteLightRow {
  id: string
  vehicle_id: string | null
  created_at: string
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

interface QuoteQueryScope {
  vehicleIdFilter?: string | undefined
  currentUserId: string
  userFavIds: string[]
}

/**
 * Query de `quotes` con todos los filtros del panel aplicados. Se parametriza
 * el SELECT porque el colapsado por vehículo consulta dos veces: primero la
 * proyección mínima (para decidir qué filas sobreviven) y después el detalle
 * completo solo de la página visible.
 */
function buildQuotesQuery(
  supabase: SupabaseServerClient,
  select: string,
  f: QuoteFilters,
  { vehicleIdFilter, currentUserId, userFavIds }: QuoteQueryScope,
) {
  let query = supabase
    .from('quotes')
    .select(select, { count: 'exact' })
    .order('created_at', { ascending: false })

  if (vehicleIdFilter) {
    query = query.eq('vehicle_id', vehicleIdFilter)
  }
  if (f.statuses.length > 0) {
    query = query.in('status', f.statuses)
  }
  if (f.reported === true) {
    query = query.gt('reports_count', 0)
  } else if (f.reported === false) {
    query = query.eq('reports_count', 0)
  }
  if (f.kinds.length > 0) {
    query = query.in('kind', f.kinds)
  }
  if (f.importSources.length > 0) {
    query = query.in('import_source', f.importSources)
  }
  if (f.advisors.length > 0) {
    query = query.in('created_by', f.advisors)
  }
  if (f.totalMin != null) {
    query = query.gte('computed_total_usd', f.totalMin)
  }
  if (f.totalMax != null) {
    query = query.lte('computed_total_usd', f.totalMax)
  }
  if (f.createdFrom) {
    query = query.gte('created_at', f.createdFrom)
  }
  if (f.createdTo) {
    query = query.lte('created_at', f.createdTo)
  }
  if (f.owner === 'mine') {
    query = query.eq('created_by', currentUserId)
  }
  if (f.owner === 'favorites') {
    query = query.in('id', userFavIds)
  }

  return query
}

/**
 * Colapsa una lista ya ordenada por `created_at desc` a una fila por vehículo
 * (la más reciente). Las cotizaciones sin vehículo vinculado no se agrupan
 * entre sí: cada una es su propio item.
 *
 * Devuelve además cuántas cotizaciones tiene cada vehículo, que la card usa
 * para insinuar que el resto está en la tab "Historial del vehículo".
 */
function collapseByVehicleId<T>(
  rows: T[],
  vehicleIdOf: (row: T) => string | null,
): { items: T[]; counts: Map<string, number> } {
  const items: T[] = []
  const counts = new Map<string, number>()
  const seen = new Set<string>()

  for (const row of rows) {
    const vehicleId = vehicleIdOf(row)
    if (!vehicleId) {
      items.push(row)
      continue
    }
    counts.set(vehicleId, (counts.get(vehicleId) ?? 0) + 1)
    if (seen.has(vehicleId)) {
      continue
    }
    seen.add(vehicleId)
    items.push(row)
  }

  return { items, counts }
}

/** IDs de cotizaciones marcadas como favoritas por el usuario actual. */
export async function getUserFavoriteQuoteIds(): Promise<Set<string>> {
  const supabase = await createClient()
  const { data } = await supabase.from('quote_favorites').select('quote_id')
  return new Set((data ?? []).map((f) => f.quote_id as string))
}

/**
 * Defaults de cambio/bolivianos por origen — fallback de las cotizaciones que
 * no traen `exchange_mode`/`show_bob` propios (las antiguas), y la fuente de
 * la que resuelven las pantallas que mezclan los tres orígenes en un mismo
 * listado (acá, `/leads/[id]`, `/compartir/[quoteId]`): cada quien indexa por
 * el `import_source` de la fila que está mostrando.
 */
export async function getQuoteDisplaySettings(): Promise<QuotePresentationSettings> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('app_settings')
    .select(
      'quote_exchange_mode_usa, quote_exchange_mode_china, quote_exchange_mode_office, quote_show_bob_usa, quote_show_bob_china, quote_show_bob_office, quote_label_official, quote_label_blue, quote_label_unified, quote_label_customs',
    )
    .eq('id', 1)
    .maybeSingle()
  return data
    ? quotePresentationSettings(data)
    : FALLBACK_QUOTE_PRESENTATION_SETTINGS
}

/** Nombre + lote del vehículo del banner "filtrando por vehículo". */
export async function getVehicleFilterInfo(
  vehicleId: string,
): Promise<{ name: string | null; lot: string | null }> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicles')
    .select('name, lot')
    .eq('id', vehicleId)
    .maybeSingle()
  return { name: data?.name ?? null, lot: data?.lot ?? null }
}

export interface QuotesListFilters {
  /** Búsqueda ya normalizada (`normalizeSearch`); vacío = sin búsqueda. */
  search: string
  page: number
  /** searchParams crudos de la página: la URL es la fuente de verdad. */
  searchParams: FilterSearchParams
  vehicleIdFilter?: string | undefined
  currentUserId: string
  userFavIds: string[]
  /**
   * Colapsa las cotizaciones de un mismo vehículo a un único item (la más
   * reciente). Se ignora cuando hay `vehicleIdFilter`: si el usuario está
   * mirando un vehículo concreto, quiere ver todas sus cotizaciones.
   */
  collapseByVehicle?: boolean | undefined
}

export interface QuotesListResult {
  quotes: QuoteDetail[] | null
  total: number
  page: number
  error: string | null
  /** Cuántas cotizaciones tiene cada vehículo del listado (solo al colapsar). */
  quoteCountByVehicle: Map<string, number>
}

/**
 * Listado de cotizaciones con filtros (estado / dueño / favoritos / vehículo)
 * y búsqueda libre.
 *
 * - Con filtro por vehículo o sin búsqueda → paginación server-side.
 * - Con búsqueda libre → abarca campos de tablas unidas (vehicle.name/lot,
 *   lead.full_name), así que trae un lote acotado (`QUOTES_SEARCH_CAP`) y
 *   filtra en memoria; sin paginación.
 * - Con `collapseByVehicle` → dos pasos: la proyección mínima decide qué
 *   cotización representa a cada vehículo y solo se hidrata la página visible.
 */
export async function getQuotesList({
  search,
  page: pageParam,
  searchParams,
  vehicleIdFilter,
  currentUserId,
  userFavIds,
  collapseByVehicle = false,
}: QuotesListFilters): Promise<QuotesListResult> {
  const supabase = await createClient()
  const f = parseQuoteFilters(searchParams)
  const isFavoritesFilter = f.owner === 'favorites'
  const scope = { vehicleIdFilter, currentUserId, userFavIds }
  const collapse = collapseByVehicle && !vehicleIdFilter
  const noCounts = new Map<string, number>()

  // El usuario no tiene favoritos — evita la query y muestra el estado vacío.
  if (isFavoritesFilter && userFavIds.length === 0) {
    return {
      quotes: [],
      total: 0,
      page: 1,
      error: null,
      quoteCountByVehicle: noCounts,
    }
  }

  // ── Búsqueda libre (sin paginación) ──────────────────────────────────────
  if (search && !vehicleIdFilter) {
    // La búsqueda abarca campos de tablas unidas, así que necesita el SELECT
    // completo: el colapsado se aplica después del filtro en memoria (sigue
    // siendo servidor; el cliente recibe la lista ya colapsada).
    const { data, error } = await buildQuotesQuery(
      supabase,
      SELECT,
      f,
      scope,
    ).limit(QUOTES_SEARCH_CAP)
    if (error) {
      return {
        quotes: null,
        total: 0,
        page: 1,
        error: error.message,
        quoteCountByVehicle: noCounts,
      }
    }
    const raw = data as unknown as QuoteDetail[] | null
    const matches =
      raw?.filter((qt) => {
        const vehicle = normalizeSearch(qt.vehicle?.name ?? '')
        const lot = normalizeSearch(qt.vehicle?.lot ?? '')
        const lead = normalizeSearch(qt.lead?.full_name ?? '')
        const title = normalizeSearch(qt.title ?? '')
        return (
          vehicle.includes(search) ||
          lot.includes(search) ||
          lead.includes(search) ||
          title.includes(search)
        )
      }) ?? null

    if (!collapse || !matches) {
      return {
        quotes: matches,
        total: matches?.length ?? 0,
        page: 1,
        error: null,
        quoteCountByVehicle: noCounts,
      }
    }
    const { items, counts } = collapseByVehicleId(
      matches,
      (qt) => qt.vehicle?.id ?? null,
    )
    return {
      quotes: items,
      total: items.length,
      page: 1,
      error: null,
      quoteCountByVehicle: counts,
    }
  }

  const page = Math.max(1, pageParam)
  const from = (page - 1) * QUOTES_LIST_PAGE_SIZE
  const to = from + QUOTES_LIST_PAGE_SIZE - 1

  // ── Colapsado por vehículo, en dos pasos ─────────────────────────────────
  if (collapse) {
    // Paso 1: solo `id, vehicle_id, created_at` — ordenado desc, así que la
    // primera aparición de cada vehículo es su cotización más reciente.
    const { data: lightData, error: lightError } = await buildQuotesQuery(
      supabase,
      LIGHT_SELECT,
      f,
      scope,
    ).limit(QUOTES_COLLAPSE_SCAN_CAP)
    if (lightError) {
      return {
        quotes: null,
        total: 0,
        page,
        error: lightError.message,
        quoteCountByVehicle: noCounts,
      }
    }

    const lightRows = (lightData as unknown as QuoteLightRow[] | null) ?? []
    const { items, counts } = collapseByVehicleId(
      lightRows,
      (row) => row.vehicle_id,
    )
    const pageIds = items.slice(from, to + 1).map((row) => row.id)
    if (pageIds.length === 0) {
      return {
        quotes: [],
        total: items.length,
        page,
        error: null,
        quoteCountByVehicle: counts,
      }
    }

    // Paso 2: el detalle completo, solo de las filas visibles.
    const { data, error } = await supabase
      .from('quotes')
      .select(SELECT)
      .in('id', pageIds)
      .order('created_at', { ascending: false })
    if (error) {
      return {
        quotes: null,
        total: 0,
        page,
        error: error.message,
        quoteCountByVehicle: noCounts,
      }
    }
    return {
      quotes: data as unknown as QuoteDetail[] | null,
      total: items.length,
      page,
      error: null,
      quoteCountByVehicle: counts,
    }
  }

  // ── Paginación server-side (con o sin filtro por vehículo) ───────────────
  const { data, count, error } = await buildQuotesQuery(
    supabase,
    SELECT,
    f,
    scope,
  ).range(from, to)
  if (error) {
    return {
      quotes: null,
      total: 0,
      page,
      error: error.message,
      quoteCountByVehicle: noCounts,
    }
  }
  return {
    quotes: data as unknown as QuoteDetail[] | null,
    total: count ?? 0,
    page,
    error: null,
    quoteCountByVehicle: noCounts,
  }
}
