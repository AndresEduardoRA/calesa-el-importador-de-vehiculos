import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Quote, Vehicle } from '@/types/database'

export const LEAD_QUOTE_HISTORY_PAGE_SIZE = 10

type QuoteVehicle = Pick<Vehicle, 'id' | 'name' | 'lot'>

export type LeadQuoteHistoryItem = Pick<
  Quote,
  | 'id'
  | 'created_at'
  | 'computed_total_usd_blue'
  | 'computed_total_bob'
  | 'kind'
  | 'status'
  | 'title'
> & {
  vehicle: QuoteVehicle | QuoteVehicle[] | null
}

export interface LeadQuoteHistoryResult {
  items: LeadQuoteHistoryItem[]
  total: number
}

/**
 * Página de cotizaciones de un lead, con búsqueda opcional por título.
 * Nota: muchas cotizaciones no tienen `title` propio (la UI cae al nombre del
 * vehículo) — la búsqueda solo filtra por `title`, no por vehículo vinculado.
 */
export async function getLeadQuoteHistory({
  leadId,
  page,
  q,
}: {
  leadId: string
  page: number
  q?: string | undefined
}): Promise<LeadQuoteHistoryResult> {
  const supabase = await createClient()
  const from = (page - 1) * LEAD_QUOTE_HISTORY_PAGE_SIZE
  const to = from + LEAD_QUOTE_HISTORY_PAGE_SIZE - 1

  let query = supabase
    .from('quotes')
    .select(
      'id, created_at, computed_total_usd_blue, computed_total_bob, kind, status, title, vehicle:vehicles(id, name, lot)',
      { count: 'exact' },
    )
    .eq('lead_id', leadId)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('title', `%${trimmed}%`)
  }

  const { data, count } = await query
    .order('created_at', { ascending: false })
    .range(from, to)
    .returns<LeadQuoteHistoryItem[]>()

  return { items: data ?? [], total: count ?? 0 }
}
