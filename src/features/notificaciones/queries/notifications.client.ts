import { createClient } from '@/lib/supabase/client'
import type { NotificationRow } from '@/types/database'
import {
  HIDDEN_NOTIFICATION_REF_TABLES,
  HIDDEN_NOTIFICATION_TYPES,
  isNotificationVisible,
} from '../lib/notification-visibility'

export const BELL_LIMIT = 15

export async function fetchRecentNotifications(
  userId: string,
): Promise<NotificationRow[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('notifications')
    .select('*')
    .eq('recipient_id', userId)
    .neq('type', HIDDEN_NOTIFICATION_TYPES[0])
    .neq('type', HIDDEN_NOTIFICATION_TYPES[1])
    .or(
      `ref_table.is.null,ref_table.not.in.(${HIDDEN_NOTIFICATION_REF_TABLES.join(',')})`,
    )
    .order('created_at', { ascending: false })
    .limit(BELL_LIMIT)
  return (data as NotificationRow[] | null) ?? []
}

export function subscribeToNewNotifications(
  userId: string,
  onInsert: (notification: NotificationRow) => void,
): () => void {
  const supabase = createClient()
  const channel = supabase
    .channel('notifications-bell')
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${userId}`,
      },
      (payload) => {
        const notification = payload.new as NotificationRow
        if (isNotificationVisible(notification)) {
          onInsert(notification)
        }
      },
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}
