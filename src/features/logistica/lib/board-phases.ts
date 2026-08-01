import type { VehicleState } from '@/types/database'

/**
 * ¿Este estado es una columna del tablero de operaciones?
 *
 * Combina tres preguntas ortogonales, todas datos del negocio:
 *
 *  · `is_logistics_phase` — ¿es una fase del proceso de importación? Columna
 *    agregada en `20260801120002`, con backfill que reprodujo exactamente el
 *    conjunto que el tablero mostraba con la heurística vieja.
 *  · `is_active` — ¿sigue vigente? Un estado jubilado no puede ser destino de
 *    ninguna transición (lo valida `change_vehicle_state()`), así que tampoco
 *    tiene sentido como columna arrastrable. Los tres estados jubilados que
 *    SÍ son logística (En tránsito, En aduana, Liberado de aduana) están
 *    marcados `is_logistics_phase = true` a propósito: los filtra esta
 *    condición, no aquella — si algún día se reactivan, vuelven al tablero
 *    solos.
 *  · `!is_final` — ¿queda algo por destrabar? Un estado final está cerrado,
 *    no trabado.
 *
 * ANTES (hasta 20260801120002) esto derivaba el conjunto de un rango de
 * `sort_order` entre 30 y 85. Era un stand-in explícitamente provisorio:
 * `vehicle_states` es un catálogo editable, así que el rango se rompía en
 * silencio apenas alguien reordenara o agregara un estado desde
 * configuración. Ya no hay heurística: agregar una fase al tablero es marcar
 * un booleano.
 */
export function isBoardPhaseState(
  state: Pick<VehicleState, 'is_logistics_phase' | 'is_active' | 'is_final'>,
): boolean {
  return state.is_logistics_phase && state.is_active && !state.is_final
}
