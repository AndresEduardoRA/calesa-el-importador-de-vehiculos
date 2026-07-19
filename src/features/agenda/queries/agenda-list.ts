import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { EventRow, Profile } from '@/types/database'

export type AgendaData = {
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  upcoming: EventRow[]
  past: EventRow[]
  pastTotal: number
}

export async function getAgendaData(
  from: number,
  to: number,
): Promise<AgendaData> {
  const supabase = await createClient()
  const now = new Date().toISOString()

  const { data: advisors } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('role', 'advisor')
    .eq('is_active', true)
    .eq('is_blocked', false)
    .order('full_name')
    .returns<Pick<Profile, 'id' | 'full_name'>[]>()

  const [upcomingResult, pastResult] = await Promise.all([
    supabase
      .from('events')
      .select('*')
      .is('deleted_at', null)
      .neq('status', 'cancelled')
      .gte('starts_at', now)
      .order('starts_at', { ascending: true })
      .limit(50)
      .returns<EventRow[]>(),
    supabase
      .from('events')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .or(`starts_at.lt.${now},status.eq.cancelled`)
      .order('starts_at', { ascending: false })
      .range(from, to)
      .returns<EventRow[]>(),
  ])

  return {
    advisors: advisors ?? [],
    upcoming: upcomingResult.data ?? [],
    past: pastResult.data ?? [],
    pastTotal: pastResult.count ?? 0,
  }
}
