import { createClient } from '@/lib/supabase/client'
import type { VehicleState, VehicleStateHistory } from '@/types/database'

export interface VehicleLogisticsSummary {
  hasAccess: boolean
  history: VehicleStateHistory[]
  allStates: VehicleState[]
  pendingReviewCount: number
}

const EMPTY: VehicleLogisticsSummary = {
  hasAccess: false,
  history: [],
  allStates: [],
  pendingReviewCount: 0,
}

/**
 * Versión resumida de `getVehicleLogisticsData` para el drawer rápido del
 * listado (solo lectura: timeline + conteo de documentos por revisar, sin
 * documentos/gastos completos ni acciones). Mismo patrón paralelo que
 * `vehicle-quotes.client.ts` / `vehicle-follow-ups.client.ts` — el drawer es
 * un árbol 100% cliente, sin Server Component que le pase props.
 */
export async function fetchVehicleLogisticsSummary(
  vehicleId: string,
): Promise<VehicleLogisticsSummary> {
  const supabase = createClient()

  const { data: access } = await supabase.rpc('can_access_vehicle_logistics', {
    p_vehicle_id: vehicleId,
  })
  if (access !== true) {
    return EMPTY
  }

  const [{ data: history }, { data: allStates }, { data: documents }] =
    await Promise.all([
      supabase
        .from('vehicle_state_history')
        .select('*')
        .eq('vehicle_id', vehicleId)
        .order('changed_at', { ascending: false })
        .limit(5)
        .returns<VehicleStateHistory[]>(),
      supabase
        .from('vehicle_states')
        .select('*')
        .order('sort_order')
        .returns<VehicleState[]>(),
      supabase
        .from('vehicle_documents')
        .select('status')
        .eq('vehicle_id', vehicleId)
        .is('deleted_at', null),
    ])

  return {
    hasAccess: true,
    history: history ?? [],
    allStates: allStates ?? [],
    pendingReviewCount: (documents ?? []).filter((d) => d.status === 'uploaded')
      .length,
  }
}
