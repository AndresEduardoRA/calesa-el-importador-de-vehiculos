import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern } from '@/lib/search-pattern'
import {
  onlyCoverPhoto,
  QUOTE_DETAIL_SELECT,
} from '@/features/cotizaciones/queries/quote-select'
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
    .select(QUOTE_DETAIL_SELECT, { count: 'exact' })
    .eq('lead_id', leadId)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('title', `%${escapeLikePattern(trimmed)}%`)
  }

  const { data, count } = await onlyCoverPhoto(query)
    .order('created_at', { ascending: false })
    .range(from, to)

  return {
    items: (data as unknown as LeadQuoteHistoryItem[] | null) ?? [],
    total: count ?? 0,
  }
}
