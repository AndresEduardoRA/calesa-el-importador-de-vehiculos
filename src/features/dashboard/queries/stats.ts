import 'server-only'
import { createClient } from '@/lib/supabase/server'

export type DashboardStatsData = {
  vehiclesCount: number
  leadsCount: number
  auctionsCount: number
  unreadCount: number
}

export async function getDashboardStatsData(
  profileId: string,
): Promise<DashboardStatsData> {
  const supabase = await createClient()

  const [vehiclesCount, leadsCount, auctionsCount, unreadCount] =
    await Promise.all([
      supabase
        .from('vehicles')
        .select('*', { count: 'exact', head: true })
        .is('deleted_at', null),
      supabase.from('leads_safe').select('*', { count: 'exact', head: true }),
      supabase
        .from('vehicles')
        .select('*', { count: 'exact', head: true })
        .is('deleted_at', null)
        .not('auction_end_at', 'is', null)
        .gt('auction_end_at', new Date().toISOString()),
      supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('recipient_id', profileId)
        .eq('is_read', false),
    ])

  return {
    vehiclesCount: vehiclesCount.count ?? 0,
    leadsCount: leadsCount.count ?? 0,
    auctionsCount: auctionsCount.count ?? 0,
    unreadCount: unreadCount.count ?? 0,
  }
}
