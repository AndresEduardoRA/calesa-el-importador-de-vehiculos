import type {
  RoleSubject,
  RoleSubjects,
} from '@/features/auth/lib/role-subjects'
import type { VehicleState, VehicleStateTransition } from '@/types/database'

/** Lo que el espejo necesita de una transición: sus extremos y su regla. */
export type StateTargetTransition = Pick<
  VehicleStateTransition,
  'id' | 'from_state_id' | 'to_state_id' | 'allowed_roles'
>

/**
 * Roles adicionales (no-sistema) concedidos en el flujo, por `roles.key`: las
 * dos tablas puente de A7 (`vehicle_state_allowed_roles`,
 * `vehicle_state_transition_allowed_roles`).
 */
export interface StateRoleGrants {
  /** `state_id` → claves de rol concedidas en esa fase. */
  byState: ReadonlyMap<string, readonly string[]>
  /** `transition_id` → claves de rol concedidas en esa transición. */
  byTransition: ReadonlyMap<string, readonly string[]>
}

export const NO_STATE_ROLE_GRANTS: StateRoleGrants = {
  byState: new Map(),
  byTransition: new Map(),
}

/**
 * ¿Este sujeto pasa el gate de rol de `change_vehicle_state()` para entrar a
 * `dest` por `transition` (`null` = el vehículo no tiene fase: estado
 * inicial)? Es la regla de la base, línea por línea:
 *
 *  1. owner y admin siempre (exención por `get_my_role()`);
 *  1b. R2 (docs/flujos-por-origen.md §6.2): o quien tiene la clave
 *     `logistics.state.transition.any`, a quien no se le aplica ni la lista de
 *     la fase ni la de la transición (el grafo y los requisitos sí: este
 *     espejo sólo decide el gate de rol);
 *  2. si no, el rol base tiene que estar en
 *     `coalesce(transición.allowed_roles, fase.allowed_roles)` — ojo: `'{}'`
 *     es «nadie más», no «cualquiera»;
 *  3. si no, alguno de sus roles tiene que estar concedido donde manda la
 *     regla: en la transición si tiene lista propia (`allowed_roles` no
 *     `null`), si no en la fase destino.
 */
export function passesRoleGate(
  subject: RoleSubject,
  dest: Pick<VehicleState, 'id' | 'allowed_roles'>,
  transition: StateTargetTransition | null,
  grants: StateRoleGrants,
): boolean {
  if (subject.baseRole === 'owner' || subject.baseRole === 'admin') {
    return true
  }
  if (subject.canTransitionAny === true) {
    return true
  }
  const ownList = transition?.allowed_roles ?? null
  const effective: readonly string[] = ownList ?? dest.allowed_roles
  if (effective.includes(subject.baseRole)) {
    return true
  }
  const granted =
    transition != null && ownList != null
      ? grants.byTransition.get(transition.id)
      : grants.byState.get(dest.id)
  return granted?.some((key) => subject.roleKeys.includes(key)) ?? false
}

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
 *  · el gate de rol del RPC (`passesRoleGate`), con los roles REALES de la
 *    persona y, si simula una perspectiva, también con los de la perspectiva:
 *    la perspectiva sólo puede esconder destinos, nunca mostrar uno que el
 *    servidor le rechazaría a quien está mirando.
 *
 * Hasta A7 (docs/repuestos-y-flujos.md §4.2) esto miraba sólo
 * `vehicle_states.allowed_roles` del destino: ignoraba la lista de la
 * transición y la exención de owner/admin, y trataba `'{}'` como «cualquiera».
 * A un asesor le ofrecía destinos que el RPC le rechazaba, y a un admin le
 * escondía uno que el RPC le aceptaba. `state-targets.baseline.test.ts` lo
 * fija contra la matriz que mide rbac-smoke.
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
  grants,
  subjects,
}: {
  allStates: VehicleState[]
  transitions: StateTargetTransition[]
  currentState: VehicleState | null
  grants: StateRoleGrants
  /** Ver `getRoleSubjects()`: los roles reales y, si simula, la perspectiva. */
  subjects: RoleSubjects
}): VehicleState[] {
  const visible = (
    dest: VehicleState,
    transition: StateTargetTransition | null,
  ): boolean =>
    dest.is_active &&
    passesRoleGate(subjects.real, dest, transition, grants) &&
    (subjects.perspective == null ||
      passesRoleGate(subjects.perspective, dest, transition, grants))

  if (currentState) {
    const byDest = new Map(
      transitions
        .filter((t) => t.from_state_id === currentState.id)
        .map((t) => [t.to_state_id, t]),
    )
    return allStates.filter((st) => {
      const transition = byDest.get(st.id)
      return transition != null && visible(st, transition)
    })
  }
  return allStates.filter((st) => st.is_initial && visible(st, null))
}

/**
 * Las filas de las dos tablas puente, ya con la clave del rol, indexadas como
 * las pide `resolveStateTargets`. Las queries las leen con un embed
 * `role:roles(key)`; PostgREST puede devolverlo como objeto o como array de
 * uno según cómo infiera la cardinalidad.
 */
export function indexStateRoleGrants({
  states,
  transitions,
}: {
  states: { state_id: string; role: RoleKeyEmbed }[]
  transitions: { transition_id: string; role: RoleKeyEmbed }[]
}): StateRoleGrants {
  const byState = new Map<string, string[]>()
  for (const row of states) {
    const key = roleKeyOf(row.role)
    if (key != null) {
      byState.set(row.state_id, [...(byState.get(row.state_id) ?? []), key])
    }
  }
  const byTransition = new Map<string, string[]>()
  for (const row of transitions) {
    const key = roleKeyOf(row.role)
    if (key != null) {
      byTransition.set(row.transition_id, [
        ...(byTransition.get(row.transition_id) ?? []),
        key,
      ])
    }
  }
  return { byState, byTransition }
}

type RoleKeyEmbed = { key: string } | { key: string }[] | null

function roleKeyOf(role: RoleKeyEmbed): string | null {
  const one = Array.isArray(role) ? role[0] : role
  return one?.key ?? null
}
