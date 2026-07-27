import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/utils'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'

export const QUOTES_LIST_PAGE_SIZE = 20
export const QUOTES_SEARCH_CAP = 500

// Use leads directly (same RLS as leads_safe) to avoid PostgREST view-cache
// ambiguity after the leads_safe view was recreated by the migration.
//
// El SELECT es el de `QuoteDetail`: incluye los campos que solo consume el
// drawer (garantía en %, moderación, VIN) para que abrir el detalle no necesite
// una segunda query.
const SELECT = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation',
  'blue_dollar, official_dollar, unified_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
  'participation_guarantee, participation_guarantee_percent, show_participation_guarantee',
  'favorites_count, reports_count, reported_by, reported_at, report_reason',
  'hybrid_export_cost, special_usa_account_enabled, special_usa_account, constants_snapshot',
  'import_source, china_snapshot, catalog_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'vehicle:vehicles(id, name, lot, year, vin, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code)',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
  'reporter:profiles!quotes_reported_by_fkey(full_name)',
].join(', ')

/** IDs de cotizaciones marcadas como favoritas por el usuario actual. */
export async function getUserFavoriteQuoteIds(): Promise<Set<string>> {
  const supabase = await createClient()
  const { data } = await supabase.from('quote_favorites').select('quote_id')
  return new Set((data ?? []).map((f) => f.quote_id as string))
}

/** Modo de cambio por defecto de la app (fallback de cotizaciones sin valor propio). */
export async function getDefaultExchangeMode(): Promise<ExchangeMode> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('app_settings')
    .select('quote_exchange_mode')
    .eq('id', 1)
    .maybeSingle()
  return (data?.quote_exchange_mode ?? 'both') as ExchangeMode
}

/**
 * Defaults de cambio/bolivianos de la app — fallback de las cotizaciones que no
 * traen `exchange_mode`/`show_bob` propios (las antiguas).
 */
export async function getQuoteDisplaySettings(): Promise<{
  exchangeMode: ExchangeMode
  showBob: boolean
}> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('app_settings')
    .select('quote_exchange_mode, quote_show_bob')
    .eq('id', 1)
    .maybeSingle()
  return {
    exchangeMode: (data?.quote_exchange_mode ?? 'both') as ExchangeMode,
    showBob: data?.quote_show_bob ?? true,
  }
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
  statusFilter?: string | undefined
  ownerFilter?: string | undefined
  vehicleIdFilter?: string | undefined
  currentUserId: string
  userFavIds: string[]
}

export interface QuotesListResult {
  quotes: QuoteDetail[] | null
  total: number
  page: number
  error: string | null
}

/**
 * Listado de cotizaciones con filtros (estado / dueño / favoritos / vehículo)
 * y búsqueda libre.
 *
 * - Con filtro por vehículo o sin búsqueda → paginación server-side.
 * - Con búsqueda libre → abarca campos de tablas unidas (vehicle.name/lot,
 *   lead.full_name), así que trae un lote acotado (`QUOTES_SEARCH_CAP`) y
 *   filtra en memoria; sin paginación.
 */
export async function getQuotesList({
  search,
  page: pageParam,
  statusFilter,
  ownerFilter,
  vehicleIdFilter,
  currentUserId,
  userFavIds,
}: QuotesListFilters): Promise<QuotesListResult> {
  const supabase = await createClient()
  const isFavoritesFilter = ownerFilter === 'favorites'

  // El usuario no tiene favoritos — evita la query y muestra el estado vacío.
  if (isFavoritesFilter && userFavIds.length === 0) {
    return { quotes: [], total: 0, page: 1, error: null }
  }

  // ── Búsqueda libre (sin paginación) ──────────────────────────────────────
  if (search && !vehicleIdFilter) {
    let query = supabase
      .from('quotes')
      .select(SELECT)
      .order('created_at', { ascending: false })
      .limit(QUOTES_SEARCH_CAP)

    if (statusFilter) {
      query = query.eq('status', statusFilter)
    }
    if (ownerFilter === 'mine') {
      query = query.eq('created_by', currentUserId)
    }
    if (isFavoritesFilter) {
      query = query.in('id', userFavIds)
    }

    const { data, error } = await query
    if (error) {
      return { quotes: null, total: 0, page: 1, error: error.message }
    }
    const raw = data as unknown as QuoteDetail[] | null
    const quotes =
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
    return { quotes, total: quotes?.length ?? 0, page: 1, error: null }
  }

  // ── Paginación server-side (con o sin filtro por vehículo) ───────────────
  const page = Math.max(1, pageParam)
  const from = (page - 1) * QUOTES_LIST_PAGE_SIZE
  const to = from + QUOTES_LIST_PAGE_SIZE - 1

  let query = supabase
    .from('quotes')
    .select(SELECT, { count: 'exact' })
    .order('created_at', { ascending: false })

  if (vehicleIdFilter) {
    query = query.eq('vehicle_id', vehicleIdFilter)
  }
  if (statusFilter) {
    query = query.eq('status', statusFilter)
  }
  if (ownerFilter === 'mine') {
    query = query.eq('created_by', currentUserId)
  }
  if (isFavoritesFilter) {
    query = query.in('id', userFavIds)
  }

  const { data, count, error } = await query.range(from, to)
  if (error) {
    return { quotes: null, total: 0, page, error: error.message }
  }
  return {
    quotes: data as unknown as QuoteDetail[] | null,
    total: count ?? 0,
    page,
    error: null,
  }
}
