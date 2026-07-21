import { createClient } from '@/lib/supabase/client'
import type { LeadQuoteHistoryItem } from './lead-quote-history'

export const LEAD_QUOTE_HISTORY_PAGE_SIZE = 10

export interface LeadQuoteHistoryResult {
  items: LeadQuoteHistoryItem[]
  total: number
}

/**
 * Página de cotizaciones de un lead, con búsqueda opcional por título
 * (fetch on-demand desde el drawer del listado). Espeja `getLeadQuoteHistory`.
 */
export async function fetchLeadQuoteHistory({
  leadId,
  page,
  q,
}: {
  leadId: string
  page: number
  q?: string | undefined
}): Promise<LeadQuoteHistoryResult> {
  const supabase = createClient()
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
