import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getLeadPhones } from '@/features/leads/queries/lead-phones'
import type { LeadSafe, LeadPhones } from '@/types/database'

export interface LeadForEdit {
  lead: LeadSafe
  phones: LeadPhones['aux']
  primaryPhone: string | null
}

/** Datos para el formulario de edición de un lead. `null` si no existe. */
export async function getLeadForEdit(id: string): Promise<LeadForEdit | null> {
  const supabase = await createClient()
  const [{ data: lead }, leadPhones] = await Promise.all([
    supabase
      .from('leads_safe')
      .select('*')
      .eq('id', id)
      .maybeSingle<LeadSafe>(),
    getLeadPhones(id),
  ])
  if (!lead) {
    return null
  }
  return {
    lead,
    phones: leadPhones?.aux ?? [],
    primaryPhone: leadPhones?.primary ?? null,
  }
}
