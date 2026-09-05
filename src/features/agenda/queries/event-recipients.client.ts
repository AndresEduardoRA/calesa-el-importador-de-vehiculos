import { createClient } from '@/lib/supabase/client'

/**
 * ¿El usuario actual es destinatario de este evento `visibility: 'selected'`?
 * Envuelve el RPC `is_event_recipient` (ya otorgado a `authenticated`, lo
 * usa la propia policy `"events: leer"` — cero permiso nuevo). Pensado para
 * un llamado puntual al abrir un evento ambiguo desde el chat (ver
 * `isEventInPersonalAgenda`), no para precargar en lote.
 */
export async function amIEventRecipient(eventId: string): Promise<boolean> {
  const supabase = createClient()
  const { data } = await supabase.rpc('is_event_recipient', {
    p_event_id: eventId,
  })
  return data ?? false
}
