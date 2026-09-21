import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern } from '@/lib/search-pattern'
import type { ExchangeMode } from '@/features/cotizaciones/types'

export const VEHICLE_QUOTE_HISTORY_PAGE_SIZE = 10

/**
 * Fila de la tab "Historial". Lleva lo justo para la card del listado **y** para
 * el mini-desglose del maestro-detalle (comparar dos cotizaciones del mismo
 * vehículo) — no la cotización entera.
 */
export interface VehicleQuoteHistoryItem {
  id: string
  created_at: string
  title: string | null
  status: string
  kind: string
  import_source: string | null
  exchange_mode: ExchangeMode | null
  show_bob: boolean | null
  blue_dollar: number
  official_dollar: number
  customs_dollar: number
  auction: number
  fob_or_msrp: number
  computed_cif: number | null
  computed_tax_total: number | null
  computed_policy: number | null
  computed_total_usd: number | null
  computed_total_usd_blue: number | null
  computed_total_bob: number | null
  creator: { full_name: string | null } | null
  lead: { full_name: string | null } | null
}

export interface VehicleQuoteHistoryResult {
  items: VehicleQuoteHistoryItem[]
  total: number
}

const SELECT = [
  'id, created_at, title, status, kind, import_source, exchange_mode, show_bob',
  'blue_dollar, official_dollar, customs_dollar, auction, fob_or_msrp',
  'computed_cif, computed_tax_total, computed_policy',
  'computed_total_usd, computed_total_usd_blue, computed_total_bob',
  'creator:profiles!quotes_created_by_fkey(full_name)',
  'lead:leads_safe(full_name)',
].join(', ')

/**
 * Otras cotizaciones del mismo vehículo (fetch on-demand desde el drawer).
 * Filtro, búsqueda y paginación son server-side; `excludeQuoteId` saca del
 * listado la cotización que se está viendo. Igual que `fetchLeadQuoteHistory`,
 * la búsqueda solo cubre `title` (muchas cotizaciones no tienen uno propio).
 */
export async function fetchVehicleQuoteHistory({
  vehicleId,
  excludeQuoteId,
  page,
  q,
}: {
  vehicleId: string
  excludeQuoteId: string
  page: number
  q?: string | undefined
}): Promise<VehicleQuoteHistoryResult> {
  const supabase = createClient()
  const from = (page - 1) * VEHICLE_QUOTE_HISTORY_PAGE_SIZE
  const to = from + VEHICLE_QUOTE_HISTORY_PAGE_SIZE - 1

  let query = supabase
    .from('quotes')
    .select(SELECT, { count: 'exact' })
    .eq('vehicle_id', vehicleId)
    .neq('id', excludeQuoteId)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('title', `%${escapeLikePattern(trimmed)}%`)
  }

  const { data, count } = await query
    .order('created_at', { ascending: false })
    .range(from, to)
    .returns<VehicleQuoteHistoryItem[]>()

  return { items: data ?? [], total: count ?? 0 }
}
