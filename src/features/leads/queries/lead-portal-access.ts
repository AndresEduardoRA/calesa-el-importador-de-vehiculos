import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { LeadPortalAccess } from '@/types/database'

/**
 * Estado del acceso al portal de un lead, o `null` si nunca se le dio de
 * alta. La policy `"lead_portal_access: asesor dueño del lead"` ya acota la
 * lectura a un asesor con `lead_advisors` vigente sobre el lead o a
 * admin/owner — no hace falta repetir ese chequeo acá.
 */
export async function getLeadPortalStatus(
  leadId: string,
): Promise<LeadPortalAccess | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_portal_access')
    .select('*')
    .eq('lead_id', leadId)
    .maybeSingle<LeadPortalAccess>()
  return data
}
