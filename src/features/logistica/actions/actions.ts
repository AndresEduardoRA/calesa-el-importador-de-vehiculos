'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ActionResult } from '../types'

/**
 * Cambia el estado de un vehículo desde el tablero de operaciones. Llama al
 * mismo RPC que `vehiculos/actions/actions.ts` (`changeVehicleState`) —
 * duplicado deliberadamente en vez de importado, porque cada action revalida
 * su propia ruta (`/logistica` acá, `/vehiculos/{id}` allá) y no tiene
 * sentido acoplar una feature a la ruta de la otra. Mismo criterio que
 * `changeOpportunityStage`/`changeOpportunityState` entre `oportunidades` y
 * `leads` (ver README de oportunidades).
 */
export async function changeVehicleStatePhase(
  vehicleId: string,
  toStateId: string,
  note: string | null,
): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('change_vehicle_state', {
    p_vehicle_id: vehicleId,
    p_to_state_id: toStateId,
    ...(note != null ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/logistica')
  return { ok: true }
}
