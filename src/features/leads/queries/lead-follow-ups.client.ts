import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern } from '@/lib/search-pattern'
import type { FollowUp } from '@/types/database'

export const LEAD_FOLLOW_UPS_PAGE_SIZE = 10

export interface LeadFollowUpsResult {
  items: FollowUp[]
  total: number
}

/**
 * Página de seguimientos de un lead, con búsqueda opcional por resumen
 * (fetch on-demand desde el drawer del listado). Espeja `getLeadFollowUps`.
 */
export async function fetchLeadFollowUps({
  leadId,
  page,
  q,
}: {
  leadId: string
  page: number
  q?: string | undefined
}): Promise<LeadFollowUpsResult> {
  const supabase = createClient()
  const from = (page - 1) * LEAD_FOLLOW_UPS_PAGE_SIZE
  const to = from + LEAD_FOLLOW_UPS_PAGE_SIZE - 1

  let query = supabase
    .from('follow_ups')
    .select('*', { count: 'exact' })
    .eq('lead_id', leadId)
    .is('deleted_at', null)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('summary', `%${escapeLikePattern(trimmed)}%`)
  }

  const { data, count } = await query
    .order('happened_at', { ascending: false })
    .range(from, to)
    .returns<FollowUp[]>()

  return { items: data ?? [], total: count ?? 0 }
}
