'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ActionResult } from '../types'

/**
 * Cambia el estado de un vehículo desde logística. Llama al mismo RPC que
 * `vehiculos/actions/actions.ts` (`changeVehicleState`) — duplicado
 * deliberadamente en vez de importado, porque cada action revalida su propio
 * conjunto de rutas y no tiene sentido acoplar una feature a la ruta de la
 * otra. Mismo criterio que `changeOpportunityStage`/`changeOpportunityState`
 * entre `oportunidades` y `leads` (ver README de oportunidades).
 *
 * **Revalida las cuatro rutas donde ese estado se ve**, no solo la que dispara
 * el cambio: `router.refresh()` del cliente solo refresca la página actual, y
 * el estado del vehículo se muestra en las cuatro. Sin esto, cambiar de fase
 * desde `/logistica/vehiculo/{id}` dejaba la ficha comercial mostrando el
 * estado viejo hasta la siguiente navegación dura.
 *
 * Sus dos consumidores toleran los paths de más sin cambios: el tablero
 * (`OperationsBoard`) mantiene un espejo optimista que resincroniza desde las
 * props de `/logistica` —la ruta que ya se revalidaba— y revierte solo si la
 * action falla; el `StateChanger` del detalle logístico hace `router.refresh()`
 * de su propia ruta. Revalidar rutas que no son la actual solo invalida cache,
 * no re-renderiza nada de más.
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
  revalidatePath('/logistica/cadena')
  revalidatePath(`/logistica/vehiculo/${vehicleId}`)
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}
