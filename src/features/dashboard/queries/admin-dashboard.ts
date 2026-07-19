import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type {
  AppSettings,
  Port,
  FollowUp,
  VehicleState,
} from '@/types/database'

export type AdminDashboardData = {
  states: VehicleState[]
  myReminders: FollowUp[]
  settings: AppSettings | null
  adminPorts: Port[]
}

export async function getAdminDashboardData(
  profileId: string,
): Promise<AdminDashboardData> {
  const supabase = await createClient()

  const [statesRes, remindersRes, settingsRes, portsRes] = await Promise.all([
    supabase.from('vehicle_states').select('*').order('sort_order'),
    supabase
      .from('follow_ups')
      .select('*')
      .eq('advisor_id', profileId)
      .eq('is_reminder', true)
      .eq('status', 'pending')
      .is('deleted_at', null)
      .order('reminder_at', { ascending: true })
      .limit(5),
    supabase
      .from('app_settings')
      .select('quote_official_dollar, quote_blue_dollar, quote_exchange_mode')
      .eq('id', 1)
      .maybeSingle<AppSettings>(),
    supabase.from('ports').select('*').order('name').returns<Port[]>(),
  ])

  return {
    states: statesRes.data ?? [],
    myReminders: (remindersRes.data ?? []) as FollowUp[],
    settings: settingsRes.data,
    adminPorts: portsRes.data ?? [],
  }
}
