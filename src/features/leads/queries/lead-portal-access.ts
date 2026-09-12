import 'server-only'
import { createClient } from '@/lib/supabase/server'

/**
 * Recorte de `lead_portal_access` seguro para llegar a un componente
 * `'use client'`. **A propósito sin `password_hash`** (ni `lead_id`,
 * `granted_by`/`revoked_by`, `created_at`/`updated_at`, que tampoco hacen
 * falta acá): un `select('*')` tipado con la fila completa serializaría el
 * hash bcrypt de la clave del portal al HTML de la página — pasó en
 * 57ca1d3. Cualquier columna nueva que se necesite en la pantalla se agrega
 * acá explícitamente, nunca ensanchando el `select` a `'*'`.
 */
export interface LeadPortalStatus {
  access_code: string
  is_enabled: boolean
  must_change_password: boolean
  last_login_at: string | null
  failed_attempts: number
  locked_until: string | null
  granted_at: string
  revoked_at: string | null
}

/**
 * Estado del acceso al portal de un lead, o `null` si nunca se le dio de
 * alta. La policy `"lead_portal_access: asesor dueño del lead"` ya acota la
 * lectura a un asesor con `lead_advisors` vigente sobre el lead o a
 * admin/owner — no hace falta repetir ese chequeo acá.
 */
export async function getLeadPortalStatus(
  leadId: string,
): Promise<LeadPortalStatus | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_portal_access')
    .select(
      'access_code, is_enabled, must_change_password, last_login_at, failed_attempts, locked_until, granted_at, revoked_at',
    )
    .eq('lead_id', leadId)
    .maybeSingle<LeadPortalStatus>()
  return data
}
