import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getAppSettingsRow } from '@/lib/app-settings'
import { normalizeSearch } from '@/lib/utils'
import {
  parseQuoteFilters,
  type QuoteFilters,
} from '@/features/cotizaciones/lib/quotes-filters'
import {
  onlyCoverPhoto,
  QUOTE_DETAIL_SELECT,
} from '@/features/cotizaciones/queries/quote-select'
import { applyQuoteListOrder } from '@/features/cotizaciones/queries/quote-list-order'
import {
  keepPairsTogether,
  pairWindow,
} from '@/features/cotizaciones/lib/quote-pairs'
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
const LIGHT_SELECT: string =
  'id, vehicle_id, created_at, dealer_pair_id, dealer_container'

interface QuoteLightRow {
  id: string
  vehicle_id: string | null
  created_at: string
  /** Para que el corte de página no parta una pareja dealer (`keepPairsTogether`). */
  dealer_pair_id: string | null
  dealer_container: number | null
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
  // `.is('deleted_at', null)` explícito, además de la política RESTRICTIVE de la papelera: implica el predicado del
  // índice parcial `quotes_list_order_idx` sin depender de cómo se inyecta la política (dealer-pareja.md §6.5).
  let query = applyQuoteListOrder(
    supabase
      .from('quotes')
      .select(select, { count: 'exact' })
      .is('deleted_at', null),
  )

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
 * Colapsa una lista ya ordenada (`applyQuoteListOrder`) a una fila por vehículo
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
  const { data } = await getAppSettingsRow()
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
  /**
   * La otra mitad de cada pareja dealer 20/40 que tiene una sola fila en `quotes` (un filtro dejó afuera a la
   * hermana, o el corte de la búsqueda la partió): la tarjeta dice «Pareja · 40 pies: $…» y el drawer abre la otra.
   * No son filas del listado ni cuentan en `total`.
   */
  pairSiblings: QuoteDetail[]
}

const NO_SIBLINGS: QuoteDetail[] = []

/**
 * Cuántos `dealer_pair_id` va en un `.in()` de la hidratación. Un uuid ocupa ~37 bytes de URL y PostgREST responde
 * 414 pasado ~8 KiB (≈ 208 ids): 100 deja margen.
 */
const PAIR_SIBLINGS_CHUNK = 100

/**
 * Hidrata la hermana de las parejas dealer que quedaron con una sola fila en `rows` (docs/dealer-pareja.md §6.3).
 *
 * Consulta de seguimiento **acotada a la página**: sólo los `dealer_pair_id` de `rows` que no tienen sus dos filas
 * ahí (≤ 21 en una página paginada; en la búsqueda libre, ≤ 250 sobre sus 500 filas, de ahí el troceo). Cada
 * pareja tiene a lo sumo dos filas (índice único), así que ninguna respuesta se acerca al corte de 1000 de
 * PostgREST. El error no se traga: vuelve al llamador, que lo muestra.
 */
async function fetchPairSiblings(
  supabase: SupabaseServerClient,
  rows: readonly Pick<QuoteDetail, 'id' | 'dealer_pair_id'>[],
): Promise<{ siblings: QuoteDetail[]; error: string | null }> {
  const rowsByPair = new Map<string, number>()
  for (const row of rows) {
    if (row.dealer_pair_id) {
      rowsByPair.set(
        row.dealer_pair_id,
        (rowsByPair.get(row.dealer_pair_id) ?? 0) + 1,
      )
    }
  }
  const lonePairs = [...rowsByPair].flatMap(([pairId, n]) =>
    n < 2 ? [pairId] : [],
  )
  if (lonePairs.length === 0) {
    return { siblings: NO_SIBLINGS, error: null }
  }

  const present = new Set(rows.map((row) => row.id))
  const siblings: QuoteDetail[] = []
  for (let i = 0; i < lonePairs.length; i += PAIR_SIBLINGS_CHUNK) {
    const { data, error } = await onlyCoverPhoto(
      supabase
        .from('quotes')
        .select(SELECT)
        .in('dealer_pair_id', lonePairs.slice(i, i + PAIR_SIBLINGS_CHUNK))
        .is('deleted_at', null),
    )
    if (error) {
      return { siblings: NO_SIBLINGS, error: error.message }
    }
    for (const row of (data as unknown as QuoteDetail[] | null) ?? []) {
      if (!present.has(row.id)) {
        siblings.push(row)
      }
    }
  }
  return { siblings, error: null }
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
 *
 * En los tres, el orden es `applyQuoteListOrder` (la pareja dealer 20/40 queda contigua) y una pareja nunca
 * se parte entre dos páginas (`keepPairsTogether`): las páginas tienen de 19 a 21 tarjetas.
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
      pairSiblings: NO_SIBLINGS,
    }
  }

  /** Una página (o la lista de la búsqueda) con la hermana hidratada de sus parejas incompletas. */
  async function withSiblings(
    result: Omit<QuotesListResult, 'pairSiblings'> & { quotes: QuoteDetail[] },
  ): Promise<QuotesListResult> {
    const { siblings, error } = await fetchPairSiblings(supabase, result.quotes)
    return {
      ...result,
      error: result.error ?? error,
      pairSiblings: siblings,
    }
  }

  // ── Búsqueda libre (sin paginación) ──────────────────────────────────────
  if (search && !vehicleIdFilter) {
    // La búsqueda abarca campos de tablas unidas, así que necesita el SELECT
    // completo: el colapsado se aplica después del filtro en memoria (sigue
    // siendo servidor; el cliente recibe la lista ya colapsada).
    const { data, error } = await onlyCoverPhoto(
      buildQuotesQuery(supabase, SELECT, f, scope),
    ).limit(QUOTES_SEARCH_CAP)
    if (error) {
      return {
        quotes: null,
        total: 0,
        page: 1,
        error: error.message,
        quoteCountByVehicle: noCounts,
        pairSiblings: NO_SIBLINGS,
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

    if (!matches) {
      return {
        quotes: null,
        total: 0,
        page: 1,
        error: null,
        quoteCountByVehicle: noCounts,
        pairSiblings: NO_SIBLINGS,
      }
    }
    if (!collapse) {
      return withSiblings({
        quotes: matches,
        total: matches.length,
        page: 1,
        error: null,
        quoteCountByVehicle: noCounts,
      })
    }
    const { items, counts } = collapseByVehicleId(
      matches,
      (qt) => qt.vehicle?.id ?? null,
    )
    return withSiblings({
      quotes: items,
      total: items.length,
      page: 1,
      error: null,
      quoteCountByVehicle: counts,
    })
  }

  const page = Math.max(1, pageParam)
  const from = (page - 1) * QUOTES_LIST_PAGE_SIZE
  // Se leen la fila de antes y la de después de la página para no partir una pareja dealer (`keepPairsTogether`).
  const window = pairWindow(from, QUOTES_LIST_PAGE_SIZE)
  const pairOf = (row: { dealer_pair_id: string | null }) => row.dealer_pair_id
  const pageOptions = { from, size: QUOTES_LIST_PAGE_SIZE, pairOf }

  // ── Colapsado por vehículo, en dos pasos ─────────────────────────────────
  if (collapse) {
    // Paso 1: solo `id, vehicle_id, created_at` (y la pareja) — ordenado, así que la
    // primera aparición de cada vehículo es su cotización más reciente.
    // OJO, deuda anotada (dealer-pareja.md §6.7, DECISIONES.md 2026-11-04): el `.limit` es 2000 pero PostgREST
    // corta en `max_rows` = 1000, así que con más de 1000 cotizaciones el colapsado trunca en silencio.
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
        pairSiblings: NO_SIBLINGS,
      }
    }

    const lightRows = (lightData as unknown as QuoteLightRow[] | null) ?? []
    const { items, counts } = collapseByVehicleId(
      lightRows,
      (row) => row.vehicle_id,
    )
    const pageIds = keepPairsTogether(
      items.slice(window.start, window.end + 1),
      pageOptions,
    ).map((row) => row.id)
    if (pageIds.length === 0) {
      return {
        quotes: [],
        total: items.length,
        page,
        error: null,
        quoteCountByVehicle: counts,
        pairSiblings: NO_SIBLINGS,
      }
    }

    // Paso 2: el detalle completo, solo de las filas visibles.
    const { data, error } = await applyQuoteListOrder(
      onlyCoverPhoto(supabase.from('quotes').select(SELECT).in('id', pageIds)),
    )
    if (error) {
      return {
        quotes: null,
        total: 0,
        page,
        error: error.message,
        quoteCountByVehicle: noCounts,
        pairSiblings: NO_SIBLINGS,
      }
    }
    return withSiblings({
      quotes: (data as unknown as QuoteDetail[] | null) ?? [],
      total: items.length,
      page,
      error: null,
      quoteCountByVehicle: counts,
    })
  }

  // ── Paginación server-side (con o sin filtro por vehículo) ───────────────
  const { data, count, error } = await onlyCoverPhoto(
    buildQuotesQuery(supabase, SELECT, f, scope),
  ).range(window.start, window.end)
  if (error) {
    return {
      quotes: null,
      total: 0,
      page,
      error: error.message,
      quoteCountByVehicle: noCounts,
      pairSiblings: NO_SIBLINGS,
    }
  }
  return withSiblings({
    quotes: keepPairsTogether(
      (data as unknown as QuoteDetail[] | null) ?? [],
      pageOptions,
    ),
    total: count ?? 0,
    page,
    error: null,
    quoteCountByVehicle: noCounts,
  })
}
