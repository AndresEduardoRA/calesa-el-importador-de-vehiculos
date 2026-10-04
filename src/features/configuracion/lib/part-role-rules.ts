import { joinNames, type FlowRoleGrants } from './flow-role-rules'

/**
 * La regla de roles de los flujos «por fase»: el de repuestos (docs/repuestos-y-flujos.md
 * §4.3) y el de China (docs/flujos-por-origen.md §6.3), que es su gemelo.
 * Es mucho más chica que la de vehículos, y a propósito:
 *
 *  · **Sólo por fase.** Las transiciones de repuestos no tienen lista propia.
 *  · **Sin exención.** Dueño y admin no pueden «siempre»: repuestos se hace
 *    cumplir por clave, así que nadie se salta la regla por su rol base.
 *  · **Sin filas, mueve cualquiera con `parts.item.advance`** (`china.unit.advance`
 *    en China). Con filas, además hay que tener uno de esos roles. Cualquier rol sirve, también los
 *    de sistema.
 *
 * Esto describe la regla; quien la decide es `change_part_item_state()` (B3).
 */

/** De qué flujo «por fase» se habla: decide sólo cómo se nombra lo que se mueve. */
export type PhaseRuleFlow = 'parts' | 'china'

const MOVED: Record<PhaseRuleFlow, string> = {
  parts: 'repuestos',
  china: 'unidades',
}

/** Los ids de rol concedidos en una fase de repuestos o de China. */
export function partPhaseRoleIds(
  stateId: string,
  grants: FlowRoleGrants,
): string[] {
  return grants.byState[stateId] ?? []
}

/**
 * ¿Nadie puede mover un repuesto hasta una fase restringida a `roleIds`?
 * Verdadero cuando hay restricción y ninguna persona que tiene
 * `parts.item.advance` tiene alguno de esos roles. Sin restricción
 * (`roleIds` vacío) no hay nada que pueda dejar a nadie afuera.
 *
 * Con `advanceHolders` ausente no se puede afirmar nada: es `false`, el aviso
 * no se inventa.
 */
export function nobodyCanMoveTo(
  roleIds: readonly string[],
  grants: Pick<FlowRoleGrants, 'advanceHolders'>,
): boolean {
  if (roleIds.length === 0 || grants.advanceHolders == null) {
    return false
  }
  return !grants.advanceHolders.some((roles) =>
    roles.some((id) => roleIds.includes(id)),
  )
}

function names(roleIds: readonly string[], grants: FlowRoleGrants): string[] {
  return roleIds
    .map((id) => grants.roles.find((r) => r.id === id)?.name)
    .filter((n): n is string => n != null)
    .sort((a, b) => a.localeCompare(b, 'es'))
}

/**
 * El aviso de «nadie puede mover hasta acá», con la regla que lo provoca. `null`
 * si no aplica. Sirve para el estado guardado (se muestra siempre) y para el
 * borrador (antes de guardar): es la misma frase.
 */
export function nobodyCanMoveMessage({
  stateName,
  roleIds,
  grants,
  flow = 'parts',
}: {
  stateName: string
  roleIds: readonly string[]
  grants: FlowRoleGrants
  flow?: PhaseRuleFlow
}): string | null {
  if (!nobodyCanMoveTo(roleIds, grants)) {
    return null
  }
  const list = joinNames(names(roleIds, grants).map((n) => `«${n}»`))
  return `Nadie puede mover ${MOVED[flow]} hasta «${stateName}»: ${
    roleIds.length === 1 ? 'el rol' : 'los roles'
  } ${list} ${
    roleIds.length === 1 ? 'no lo tiene' : 'no los tiene'
  } ninguna persona que tenga el permiso de mover ${MOVED[flow]} de fase.`
}

/** La regla en una frase, para el resumen. */
export function describePartRule(
  roleIds: readonly string[],
  grants: FlowRoleGrants,
  flow: PhaseRuleFlow = 'parts',
): string {
  if (roleIds.length === 0) {
    return `Cualquiera que tenga el permiso de mover ${MOVED[flow]} de fase.`
  }
  return `Quien tenga el permiso de mover ${MOVED[flow]} de fase y además ${
    roleIds.length === 1 ? 'el rol' : 'alguno de los roles'
  } ${joinNames(names(roleIds, grants).map((n) => `«${n}»`))}.`
}
