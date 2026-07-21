import { createClient } from '@/lib/supabase/client'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'

export const VEHICLE_QUOTES_PAGE_SIZE = 10

export interface VehicleQuotesResult {
  items: QuoteWithLinks[]
  total: number
}

const SELECT = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation, hybrid_export_cost',
  'special_usa_account_enabled, special_usa_account',
  'blue_dollar, official_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
  'participation_guarantee, show_participation_guarantee, constants_snapshot, import_source, china_snapshot, catalog_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob, unified_dollar, favorites_count, reports_count',
  'creator:profiles!quotes_created_by_fkey(full_name, handle)',
  'lead:leads_safe(id, full_name)',
].join(', ')

type QuoteRow = Omit<QuoteWithLinks, 'vehicle' | 'lead'> & {
  lead: { id: string | null; full_name: string | null } | null
}

/**
 * Página de cotizaciones de un vehículo, con búsqueda opcional por título
 * (fetch on-demand desde el drawer). Nota: muchas cotizaciones no tienen
 * `title` propio — igual que `getLeadQuoteHistory`, la búsqueda solo filtra
 * por `title`.
 */
export async function fetchVehicleQuotes({
  vehicle,
  page,
  q,
}: {
  vehicle: Vehicle
  page: number
  q?: string | undefined
}): Promise<VehicleQuotesResult> {
  const supabase = createClient()
  const from = (page - 1) * VEHICLE_QUOTES_PAGE_SIZE
  const to = from + VEHICLE_QUOTES_PAGE_SIZE - 1

  let query = supabase
    .from('quotes')
    .select(SELECT, { count: 'exact' })
    .eq('vehicle_id', vehicle.id)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('title', `%${trimmed}%`)
  }

  const { data, count } = await query
    .order('created_at', { ascending: false })
    .range(from, to)

  const rows = (data as unknown as QuoteRow[]) ?? []
  const items: QuoteWithLinks[] = rows.map((q) => ({
    ...q,
    vehicle,
    lead:
      q.lead?.id && q.lead?.full_name
        ? { id: q.lead.id, full_name: q.lead.full_name }
        : null,
  }))

  return { items, total: count ?? 0 }
}
