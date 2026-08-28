import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern } from '@/lib/search-pattern'
import { QUOTE_LINKS_SELECT } from '@/features/cotizaciones/queries/quote-select'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'

export const VEHICLE_QUOTES_PAGE_SIZE = 10

export interface VehicleQuotesResult {
  items: QuoteWithLinks[]
  total: number
}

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
    .select(QUOTE_LINKS_SELECT, { count: 'exact' })
    .eq('vehicle_id', vehicle.id)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('title', `%${escapeLikePattern(trimmed)}%`)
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
