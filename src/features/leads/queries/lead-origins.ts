import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { LeadOriginRow } from '@/types/database'

/** Orígenes ofrecibles para un lead nuevo o una reasignación — panel de filtros. */
export async function getActiveLeadOrigins(): Promise<LeadOriginRow[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_origins')
    .select('*')
    .eq('is_active', true)
    .order('sort_order')
  return data ?? []
}
