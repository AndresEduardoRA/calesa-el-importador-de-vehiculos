import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { NotificationType } from '@/types/database'

export interface AdminQueueNotification {
  id: string
  type: NotificationType
  title: string
  body: string | null
  refTable: string | null
  refId: string | null
  createdAt: string
}

export interface AdminQueueNotificationsResult {
  notifications: AdminQueueNotification[]
  /** No leídas operativas sin recortar por el tope, para el contador. */
  total: number
}

/**
 * Los tipos que representan **trabajo de operación**. Los demás valores de
 * `notification_type` (subastas ganadas, leads compartidos, `general`…) son
 * avisos: viven en la campanita, no en una cola de trabajo.
 *
 * `auction_ending_soon` entra porque tiene ventana de acción (pujar antes de
 * que cierre), no solo informativa.
 */
const QUEUE_TYPES: NotificationType[] = [
  'vehicle_stalled',
  'customs_tax_due',
  'shipment_eta_due',
  'expense_over_budget',
  'auction_ending_soon',
]

const NOTIF_LIMIT = 25
// Más viejo que esto y el anti-spam de la función emisora (24–72 h según el
// tipo) ya la re-emitió, o dejó de ser relevante.
const NOTIF_WINDOW_DAYS = 30

/**
 * Notificaciones operativas **no leídas** dirigidas al admin actual.
 *
 * No usa ni modifica `getNotificationsList()`: esa es la paginación cruda de
 * `/notificaciones` (dos índices de `.range()`, sin filtro de tipo ni de
 * leído). Acá se replica la lectura con los filtros propios de esta cola.
 *
 * El `recipient_id` se filtra explícitamente además de la RLS
 * (`notifications: leer propias`): la política ya lo garantiza, pero dejarlo a
 * la vista evita que este archivo se lea como si trajera notificaciones de
 * terceros. No las trae — y no puede: no hay política que se lo permita.
 */
export async function getAdminQueueNotifications(
  profileId: string,
): Promise<AdminQueueNotificationsResult> {
  const supabase = await createClient()
  const windowStart = new Date(
    Date.now() - NOTIF_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString()

  const { data, count } = await supabase
    .from('notifications')
    .select('id, type, title, body, ref_table, ref_id, created_at', {
      count: 'exact',
    })
    .eq('recipient_id', profileId)
    .eq('is_read', false)
    .in('type', QUEUE_TYPES)
    .gte('created_at', windowStart)
    .order('created_at', { ascending: false })
    .limit(NOTIF_LIMIT)

  const notifications: AdminQueueNotification[] = (data ?? []).map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    refTable: n.ref_table,
    refId: n.ref_id,
    createdAt: n.created_at,
  }))

  return { notifications, total: count ?? notifications.length }
}
