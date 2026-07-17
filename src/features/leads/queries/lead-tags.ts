import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { LeadTag } from '@/types/database'

/** Etiquetas de lead del asesor actual, ordenadas por nombre. */
export async function getMyLeadTags(): Promise<LeadTag[]> {
  const supabase = await createClient()
  const { data } = await supabase.from('lead_tags').select('*').order('name')
  return data ?? []
}

/** IDs de las etiquetas asignadas a un lead. */
export async function getLeadTagAssignments(leadId: string): Promise<string[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_tag_assignments')
    .select('tag_id')
    .eq('lead_id', leadId)
  return (data ?? []).map((r) => r.tag_id)
}
