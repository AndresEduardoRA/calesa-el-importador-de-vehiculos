import { createClient } from '@/lib/supabase/client'

export interface WebContactRequestSummary {
  id: string
  ref_code: string
  status: string
  lead_id: string | null
}

/**
 * Trae el estado de `web_contact_requests` para un lote de ids ya acotado
 * (las notificaciones que el consumidor ya tiene en pantalla: últimas 15 de
 * la campanita, o la página actual de `/notificaciones`). `notifications` no
 * guarda `ref_code`/`status`/`lead_id` — solo `ref_id` (el uuid de la fila).
 */
export async function fetchWebContactRequests(
  ids: string[],
): Promise<WebContactRequestSummary[]> {
  if (ids.length === 0) {
    return []
  }
  const supabase = createClient()
  const { data } = await supabase
    .from('web_contact_requests')
    .select('id, ref_code, status, lead_id')
    .in('id', ids)
  return data ?? []
}
