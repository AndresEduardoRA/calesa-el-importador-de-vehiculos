import 'server-only'
import { createClient } from '@/lib/supabase/server'

/** Si el usuario actual marcó este lead como favorito. */
export async function isLeadFavorite(leadId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_favorites')
    .select('lead_id')
    .eq('lead_id', leadId)
    .maybeSingle()
  return data != null
}
