import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern } from '@/lib/search-pattern'
import type { VehicleFollowUp } from '@/types/database'

export const VEHICLE_FOLLOW_UPS_PAGE_SIZE = 10

export interface VehicleFollowUpsResult {
  items: VehicleFollowUp[]
  total: number
}

/**
 * Página de seguimientos de un vehículo, con búsqueda opcional por resumen
 * (fetch on-demand desde el drawer). Espeja `getLeadFollowUps`.
 */
export async function fetchVehicleFollowUps({
  vehicleId,
  page,
  q,
}: {
  vehicleId: string
  page: number
  q?: string | undefined
}): Promise<VehicleFollowUpsResult> {
  const supabase = createClient()
  const from = (page - 1) * VEHICLE_FOLLOW_UPS_PAGE_SIZE
  const to = from + VEHICLE_FOLLOW_UPS_PAGE_SIZE - 1

  let query = supabase
    .from('vehicle_follow_ups')
    .select('*', { count: 'exact' })
    .eq('vehicle_id', vehicleId)
    .is('deleted_at', null)

  const trimmed = q?.trim()
  if (trimmed) {
    query = query.ilike('summary', `%${escapeLikePattern(trimmed)}%`)
  }

  const { data, count } = await query
    .order('happened_at', { ascending: false })
    .range(from, to)
    .returns<VehicleFollowUp[]>()

  return { items: data ?? [], total: count ?? 0 }
}
