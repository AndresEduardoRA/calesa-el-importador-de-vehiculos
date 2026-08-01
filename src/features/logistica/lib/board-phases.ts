import type { VehicleState } from '@/types/database'

/**
 * Rango de `sort_order` que define las columnas del tablero de operaciones:
 * la cadena logística propiamente dicha, sin los estados de venta.
 *
 * No existe hoy una columna en `vehicle_states` que distinga "estado
 * logístico" de "estado de venta" — se propuso agregar algo como
 * `vehicle_states.is_logistics_phase boolean`, pero esa es una decisión de
 * negocio (qué estados entran, qué pasa cuando se crea uno nuevo) que no
 * corresponde tomar sin más: PENDIENTE DE APROBACIÓN. Mientras tanto se
 * deriva de `sort_order`, que ya es la fuente de verdad del orden del
 * negocio (ver 20260731090007_logistics_seed.sql y
 * 20260731100001_logistics_reinstate_prep_state.sql):
 *
 *   30  Subasta ganada                    (entrada al flujo, tras el remate)
 *   32–54  los 9 estados granulares nuevos (grúa, patio USA, embarque,
 *          arribo, chapería, tránsito terrestre, nacionalización, RUAT)
 *   80  En patio
 *   85  Alistamiento / preparación final  (última parada antes de venta)
 *
 * En 90 arranca la etapa comercial (Reservado, Pago parcial...), así que 85
 * es el límite superior natural. El límite inferior es 30: 10/20 son
 * pre-remate (En subasta, Pendiente de resultado), fuera del alcance de este
 * tablero.
 *
 * `is_final` se excluye aparte porque "Subasta perdida" (sort_order 35, un
 * callejón sin salida) cae dentro del rango numérico pero no es una fase
 * operativa con algo que destrabar — un vehículo en un estado final está
 * cerrado, no "trabado". `is_active` se excluye porque un estado jubilado no
 * puede ser destino de ninguna transición (ver
 * 20260731090005_logistics_state_requirements.sql) y por lo tanto tampoco
 * tiene sentido como columna arrastrable.
 *
 * PUNTO DE EXTENSIÓN: si se agrega la columna `is_logistics_phase`,
 * reemplazar `isBoardPhaseState` por un filtro directo sobre ella y borrar
 * este rango.
 */
export const LOGISTICS_PHASE_SORT_ORDER = { min: 30, max: 85 } as const

export function isBoardPhaseState(
  state: Pick<VehicleState, 'sort_order' | 'is_active' | 'is_final'>,
): boolean {
  return (
    state.is_active &&
    !state.is_final &&
    state.sort_order >= LOGISTICS_PHASE_SORT_ORDER.min &&
    state.sort_order <= LOGISTICS_PHASE_SORT_ORDER.max
  )
}
