import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { NotificationRow } from '@/types/database'

export async function getNotificationsList(
  from: number,
  to: number,
): Promise<{ notifications: NotificationRow[]; total: number }> {
  const supabase = await createClient()

  const { data: notifications, count } = await supabase
    .from('notifications')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)
    .returns<NotificationRow[]>()

  return { notifications: notifications ?? [], total: count ?? 0 }
}
