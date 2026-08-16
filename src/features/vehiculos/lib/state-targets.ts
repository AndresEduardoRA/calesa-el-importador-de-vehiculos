import type { VehicleState, VehicleStateTransition } from '@/types/database'

/**
 * Estados a los que este vehículo puede moverse: los destinos configurados en
 * `vehicle_state_transitions` desde el estado actual, o los estados iniciales
 * si todavía no tiene ninguno (mismo comportamiento que `change_vehicle_state()`
 * cuando `current_state_id` es null).
 *
 * Se filtran además por:
 *  · `is_active` — los estados jubilados por la granularidad logística siguen
 *    referenciados por transiciones viejas que no se borraron, pero el RPC ya
 *    los rechaza como destino.
 *  · `allowed_roles` — vacío significa "cualquiera"; si no, el rol tiene que
 *    estar en la lista.
 *
 * Vivía inline en `queries/vehicle-detail.ts`; se extrajo acá al aparecer el
 * segundo consumidor (`queries/vehicle-logistics-page.ts`, la página de
 * detalle logístico) para que la regla no quede duplicada. Función pura: no
 * consulta nada, recibe el catálogo ya cargado.
 */
export function resolveStateTargets({
  allStates,
  transitions,
  currentState,
  role,
}: {
  allStates: VehicleState[]
  transitions: Pick<VehicleStateTransition, 'from_state_id' | 'to_state_id'>[]
  currentState: VehicleState | null
  /** `roles.key` de la perspectiva activa (RBAC Fase 3: ya no es el enum). */
  role: string
}): VehicleState[] {
  let targets: VehicleState[]
  if (currentState) {
    const allowed = transitions
      .filter((t) => t.from_state_id === currentState.id)
      .map((t) => t.to_state_id)
    targets = allStates.filter((st) => allowed.includes(st.id))
  } else {
    targets = allStates.filter((st) => st.is_initial)
  }

  return targets.filter(
    (st) =>
      st.is_active &&
      (st.allowed_roles.length === 0 ||
        (st.allowed_roles as string[]).includes(role)),
  )
}
