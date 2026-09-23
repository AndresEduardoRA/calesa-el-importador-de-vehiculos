import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { NotificationRow } from '@/types/database'
import {
  HIDDEN_NOTIFICATION_REF_TABLES,
  HIDDEN_NOTIFICATION_TYPES,
} from '../lib/notification-visibility'

export async function getNotificationsList(
  from: number,
  to: number,
): Promise<{ notifications: NotificationRow[]; total: number }> {
  const supabase = await createClient()

  const { data: notifications, count } = await supabase
    .from('notifications')
    .select('*', { count: 'exact' })
    .neq('type', HIDDEN_NOTIFICATION_TYPES[0])
    .neq('type', HIDDEN_NOTIFICATION_TYPES[1])
    .or(
      `ref_table.is.null,ref_table.not.in.(${HIDDEN_NOTIFICATION_REF_TABLES.join(',')})`,
    )
    .order('created_at', { ascending: false })
    .range(from, to)
    .returns<NotificationRow[]>()

  return { notifications: notifications ?? [], total: count ?? 0 }
}
