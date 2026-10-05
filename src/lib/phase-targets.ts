/**
 * A qué fases deja ir el grafo de un flujo (`*_state_transitions`) desde un conjunto de
 * entidades. Lo usan las dos hojas de contenedores —`/china/contenedores` y
 * `/repuestos/contenedores`— para que «Marcar llegó» ofrezca sólo destinos a los que alguien del
 * contenedor puede ir, y no todas las fases activas (docs/auditoria-coherencia.md, §1.b).
 *
 * El filtro es del **grafo**, no de los roles ni de los requisitos: esos los sigue decidiendo la
 * RPC de cambio de fase unidad por unidad, y devuelve el motivo de cada rechazo.
 */
export interface PhaseTransition {
  from_state_id: string
  to_state_id: string
}

/**
 * Los ids de las fases a las que el grafo deja ir desde **alguna** de `fromStateIds` (la unión: un
 * contenedor con unidades en dos fases ofrece lo que cualquiera de las dos puede alcanzar; la RPC
 * rechaza, con su motivo, a quien no pueda). Vacío si no hay desde dónde.
 */
export function reachableTargets(
  fromStateIds: readonly string[],
  transitions: readonly PhaseTransition[],
): Set<string> {
  const from = new Set(fromStateIds)
  const targets = new Set<string>()
  for (const t of transitions) {
    if (from.has(t.from_state_id)) {
      targets.add(t.to_state_id)
    }
  }
  return targets
}

/** Las fases de `states` a las que el grafo deja ir desde `fromStateIds`, en el orden recibido. */
export function offeredTargetStates<S extends { id: string }>(
  states: readonly S[],
  fromStateIds: readonly string[],
  transitions: readonly PhaseTransition[],
): S[] {
  const targets = reachableTargets(fromStateIds, transitions)
  return states.filter((s) => targets.has(s.id))
}
