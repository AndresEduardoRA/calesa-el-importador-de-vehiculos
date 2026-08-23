import type { VehicleStateHistory } from '@/types/database'

const MS_PER_DAY = 1000 * 60 * 60 * 24

/**
 * Días desde la última entrada al estado ACTUAL.
 *
 * No alcanza con la fila más reciente del historial sin más: si
 * `current_state_id` se reasignó alguna vez por fuera de
 * `change_vehicle_state()` (pasó al jubilar estados), esa fila puede apuntar a
 * un estado que ya no es el actual. Se filtra por `to_state_id` y se cae a
 * `createdAt` si ninguna fila coincide (estado inicial asignado al crear).
 *
 * Mismo criterio que `daysInState` de la lista de logística, que lo obtiene ya
 * resuelto de `logistics_vehicles.state_entered_at`. Acá se calcula en JS
 * porque las superficies que lo usan —la ficha comercial, el drawer de lead, el
 * de cotización— leen `vehicles` directo: esa vista está detrás de los permisos
 * de logística y un asesor no la ve, pero sí tiene que poder responder "¿dónde
 * está mi auto?".
 */
export function daysInCurrentState(
  history: Pick<VehicleStateHistory, 'to_state_id' | 'changed_at'>[],
  currentStateId: string | null,
  createdAt: string,
): number {
  const entry = currentStateId
    ? history.find((h) => h.to_state_id === currentStateId)
    : undefined
  const since = entry?.changed_at ?? createdAt
  return Math.floor((Date.now() - new Date(since).getTime()) / MS_PER_DAY)
}

/** El mismo cálculo cuando ya se resolvió desde cuándo. */
export function daysSince(since: string): number {
  return Math.floor((Date.now() - new Date(since).getTime()) / MS_PER_DAY)
}

/** "Desde hoy" / "Hace N días" — una sola redacción para todas las superficies. */
export function formatDaysInState(days: number): string {
  return days === 0 ? 'Desde hoy' : `Hace ${days} día${days === 1 ? '' : 's'}`
}
