import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { LeadPhones } from '@/types/database'

/** Teléfono principal + auxiliares de un lead al que el usuario tiene acceso. */
export async function getLeadPhones(
  leadId: string,
): Promise<LeadPhones | null> {
  const supabase = await createClient()
  const { data } = await supabase.rpc('get_lead_phones', { p_lead_id: leadId })
  return (data as LeadPhones | null) ?? null
}
