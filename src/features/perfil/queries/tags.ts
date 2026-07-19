import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { LeadTag } from '@/types/database'

export async function getMyTags(): Promise<LeadTag[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_tags')
    .select('*')
    .order('name')
    .returns<LeadTag[]>()
  return data ?? []
}
