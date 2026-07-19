import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Vehicle, VehicleState } from '@/types/database'

export type OwnerDashboardData = {
  recentVehicles: Partial<Vehicle>[]
  states: VehicleState[]
}

export async function getOwnerDashboardData(): Promise<OwnerDashboardData> {
  const supabase = await createClient()

  const [vRes, sRes] = await Promise.all([
    supabase
      .from('vehicles')
      .select(
        'id, name, lot, year, price, image_url, current_state_id, created_at',
      )
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('vehicle_states').select('*').order('sort_order'),
  ])

  const recentVehicles = (vRes.data ?? []) as Partial<Vehicle>[]
  const states = vRes.error ? [] : ((sRes.data ?? []) as VehicleState[])

  return { recentVehicles, states }
}
