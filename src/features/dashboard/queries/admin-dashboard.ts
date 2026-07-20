import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { AppSettings, Port, VehicleState } from '@/types/database'

export type AdminDashboardData = {
  states: VehicleState[]
  settings: AppSettings | null
  adminPorts: Port[]
}

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const supabase = await createClient()

  const [statesRes, settingsRes, portsRes] = await Promise.all([
    supabase.from('vehicle_states').select('*').order('sort_order'),
    supabase
      .from('app_settings')
      .select('quote_official_dollar, quote_blue_dollar, quote_exchange_mode')
      .eq('id', 1)
      .maybeSingle<AppSettings>(),
    supabase.from('ports').select('*').order('name').returns<Port[]>(),
  ])

  return {
    states: statesRes.data ?? [],
    settings: settingsRes.data,
    adminPorts: portsRes.data ?? [],
  }
}
