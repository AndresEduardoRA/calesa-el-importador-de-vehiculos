import { createClient } from '@/lib/supabase/client'
import { isBoardPhaseState } from '@/features/logistica/lib/board-phases'
import { daysInCurrentState } from '@/features/logistica/lib/days-in-state'

export interface VehiclePhase {
  vehicleId: string
  /** Nombre del estado actual, sea o no una fase de la cadena logística. */
  stateName: string
  stateColor: string | null
  /** `false` = el vehículo está en un estado de venta ("Reservado",
   *  "Entregado"), no en la cadena de importación. Quien lo muestre decide si
   *  igual vale la pena: el dato sigue siendo "dónde está el auto". */
  isLogisticsPhase: boolean
  daysInState: number
}

/**
 * Fase actual de un puñado de vehículos, para las superficies de OTRAS features
 * que necesitan responder "¿dónde está mi auto?" sin salir de donde están: el
 * drawer de lead y el de cotización.
 *
 * Lee `vehicles` + `vehicle_states` + `vehicle_state_history` y no la vista
 * `logistics_vehicles`, que trae `state_entered_at` ya calculado pero está
 * detrás de los permisos de logística — un asesor no la ve, y es justamente
 * quien más necesita este dato.
 *
 * Aditiva: no cambia ninguna query ni ningún tipo existente. Se le pasan los
 * `vehicle_id` que la pantalla ya tiene en pantalla (una página de resultados,
 * nunca el catálogo entero).
 */
export async function fetchVehiclePhases(
  vehicleIds: string[],
): Promise<Map<string, VehiclePhase>> {
  const ids = [...new Set(vehicleIds)]
  const result = new Map<string, VehiclePhase>()
  if (ids.length === 0) {
    return result
  }

  const supabase = createClient()
  const [{ data: vehicles }, { data: history }] = await Promise.all([
    supabase
      .from('vehicles')
      // `!vehicles_current_state_fk` es obligatorio: `vehicles` tiene DOS claves
      // foráneas a `vehicle_states` (`current_state_id` y
      // `auction_auto_state_id`), así que el embed sin calificar es ambiguo y
      // PostgREST lo rechaza.
      .select(
        'id, created_at, current_state_id, state:vehicle_states!vehicles_current_state_fk(id, name, color, is_logistics_phase, is_active, is_final)',
      )
      .in('id', ids)
      .is('deleted_at', null),
    supabase
      .from('vehicle_state_history')
      .select('vehicle_id, to_state_id, changed_at')
      .in('vehicle_id', ids)
      .order('changed_at', { ascending: false }),
  ])

  const historyByVehicle = new Map<
    string,
    { to_state_id: string; changed_at: string }[]
  >()

  for (const row of history ?? []) {
    const list = historyByVehicle.get(row.vehicle_id) ?? []

    list.push({
      to_state_id: row.to_state_id,
      changed_at: row.changed_at,
    })

    historyByVehicle.set(row.vehicle_id, list)
  }

  for (const v of vehicles ?? []) {
    const state = Array.isArray(v.state) ? v.state[0] : v.state
    if (!state) {
      continue
    }
    result.set(v.id, {
      vehicleId: v.id,
      stateName: state.name,
      stateColor: state.color,
      isLogisticsPhase: isBoardPhaseState(state),
      daysInState: daysInCurrentState(
        historyByVehicle.get(v.id) ?? [],
        v.current_state_id,
        v.created_at,
      ),
    })
  }

  return result
}
