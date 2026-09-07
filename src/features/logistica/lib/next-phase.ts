import type { VehicleState } from '@/types/database'
import { isBoardPhaseState } from './board-phases'

/**
 * El destino del **camino feliz** desde una fase: la fase de tablero
 * alcanzable con el menor `sort_order` mayor al actual.
 *
 * Por qué hace falta una regla y no alcanza con "la transición configurada":
 * el grafo de `vehicle_state_transitions` **no es una línea**. «En patio»
 * tiene 6 salidas (§A.3 del rediseño), así que "avanzar" tiene que elegir una,
 * y la única elección que no inventa nada es la siguiente fase de la cadena
 * por `sort_order`. Todo lo demás —retroceder, saltar, cancelar— sigue siendo
 * asunto de `StateChanger`, que este helper no reemplaza.
 *
 * Devuelve `null` cuando no hay ninguna: fin de la cadena, o sin transición
 * hacia adelante configurada. **`null` no es "bloqueado"** — un vehículo sin
 * destino no está trabado, terminó. Quien renderice tiene que distinguirlos:
 * el motivo de bloqueo lo da `computeTransitionBlock`, no esta función.
 *
 * Espeja el CTE `next_phase` de `logistics_chain_summary()`
 * (`20260907170000`), que calcula lo mismo en SQL para el conteo por fase.
 * Si esta regla cambia, cambian las dos o el conteo del encabezado de grupo
 * deja de cerrar con lo que muestran sus filas.
 */
export function nextBoardPhase(
  fromStateId: string,
  boardStates: VehicleState[],
  /** stateId origen -> Set de stateId destino con transición configurada. */
  transitionsFrom: Map<string, Set<string>>,
): VehicleState | null {
  const from = boardStates.find((s) => s.id === fromStateId)
  if (!from || !isBoardPhaseState(from)) {
    return null
  }
  const reachable = transitionsFrom.get(fromStateId)
  if (!reachable || reachable.size === 0) {
    return null
  }

  let best: VehicleState | null = null
  for (const state of boardStates) {
    if (!reachable.has(state.id) || !isBoardPhaseState(state)) {
      continue
    }
    if (state.sort_order <= from.sort_order) {
      continue
    }
    // Desempate por id, igual que el `order by t.sort_order, t.id` del SQL:
    // dos fases con el mismo sort_order tienen que elegir la misma de los dos
    // lados.
    if (
      best == null ||
      state.sort_order < best.sort_order ||
      (state.sort_order === best.sort_order && state.id < best.id)
    ) {
      best = state
    }
  }
  return best
}
