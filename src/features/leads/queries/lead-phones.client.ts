import { createClient } from '@/lib/supabase/client'
import type { LeadPhones } from '@/types/database'

/** Teléfono principal + auxiliares de un lead al que el usuario tiene acceso. */
export async function fetchLeadPhones(
  leadId: string,
): Promise<LeadPhones | null> {
  const supabase = createClient()
  const { data } = await supabase.rpc('get_lead_phones', { p_lead_id: leadId })
  return (data as LeadPhones | null) ?? null
}
