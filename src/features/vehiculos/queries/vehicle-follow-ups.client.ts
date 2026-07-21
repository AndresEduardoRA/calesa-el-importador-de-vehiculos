import { createClient } from '@/lib/supabase/client'
import type { VehicleFollowUp } from '@/types/database'

export const VEHICLE_FOLLOW_UPS_PAGE_SIZE = 10

export interface VehicleFollowUpsResult {
  items: VehicleFollowUp[]
  total: number
}

/** Página de seguimientos de un vehículo, fetch on-demand desde el drawer. */
export async function fetchVehicleFollowUps({
  vehicleId,
  page,
}: {
  vehicleId: string
  page: number
}): Promise<VehicleFollowUpsResult> {
  const supabase = createClient()
  const from = (page - 1) * VEHICLE_FOLLOW_UPS_PAGE_SIZE
  const to = from + VEHICLE_FOLLOW_UPS_PAGE_SIZE - 1

  const { data, count } = await supabase
    .from('vehicle_follow_ups')
    .select('*', { count: 'exact' })
    .eq('vehicle_id', vehicleId)
    .is('deleted_at', null)
    .order('happened_at', { ascending: false })
    .range(from, to)
    .returns<VehicleFollowUp[]>()

  return { items: data ?? [], total: count ?? 0 }
}
