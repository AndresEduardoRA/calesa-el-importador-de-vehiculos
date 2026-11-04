import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { escapeLikePattern } from '@/lib/search-pattern'
import {
  onlyCoverPhoto,
  QUOTE_DETAIL_SELECT,
} from '@/features/cotizaciones/queries/quote-select'
import { applyQuoteListOrder } from '@/features/cotizaciones/queries/quote-list-order'
import {
  keepPairsTogether,
  pairWindow,
} from '@/features/cotizaciones/lib/quote-pairs'
import type { QuoteDetail } from '@/features/cotizaciones/types'

export const LEAD_QUOTE_HISTORY_PAGE_SIZE = 10

/**
 * El card del lead abre el mismo `QuoteQuickDrawer` que el listado de
 * cotizaciones (eliminar, moderar, compartir, "cotizar de nuevo"), así que
 * necesita la cotización completa, no una proyección.
 */
export type LeadQuoteHistoryItem = QuoteDetail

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
  // Una fila de cada lado de la página, para no partir una pareja dealer 20/40 entre dos (`keepPairsTogether`).
  const window = pairWindow(from, LEAD_QUOTE_HISTORY_PAGE_SIZE)

  let query = supabase
    .from('quotes')
    .select(QUOTE_DETAIL_SELECT, { count: 'exact' })
    .eq('lead_id', leadId)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('title', `%${escapeLikePattern(trimmed)}%`)
  }

  const { data, count } = await applyQuoteListOrder(
    onlyCoverPhoto(query),
  ).range(window.start, window.end)

  return {
    items: keepPairsTogether(
      (data as unknown as LeadQuoteHistoryItem[] | null) ?? [],
      {
        from,
        size: LEAD_QUOTE_HISTORY_PAGE_SIZE,
        pairOf: (q) => q.dealer_pair_id,
      },
    ),
    total: count ?? 0,
  }
}
