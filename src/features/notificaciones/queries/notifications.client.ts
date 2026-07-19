import { createClient } from '@/lib/supabase/client'
import type { NotificationRow } from '@/types/database'

export const BELL_LIMIT = 15

export async function fetchRecentNotifications(
  userId: string,
): Promise<NotificationRow[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('notifications')
    .select('*')
    .eq('recipient_id', userId)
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
      (payload) => onInsert(payload.new as NotificationRow),
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}
