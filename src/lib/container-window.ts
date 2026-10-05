/**
 * La marca de fase «Se puede asignar contenedor» (`allows_container_assignment`, H9 de
 * docs/auditoria-coherencia.md) tal como la leen las pantallas. Quien la hace cumplir es la base
 * (los triggers de `vehicle_transport`, `china_unit_transport` y `part_items`, y
 * `set_china_container_transport`): esto sólo ADELANTA el rechazo para que la persona no escriba
 * algo que no se va a guardar. Se calcula con la fila de la fase, que es la configuración, no con
 * una copia de la regla.
 *
 * Fuera de las fases con la marca encendida el contenedor —y en USA la referencia (booking / BL)—
 * no se pone, no se cambia ni se vacía; lo que la entidad ya tenía se conserva.
 */
export interface ContainerWindow {
  /** Nombre de la fase actual de la entidad. */
  phaseName: string
  /** `allows_container_assignment` de esa fase: `false` = ahí no se asigna contenedor. */
  allowed: boolean
}

/**
 * El aviso junto al campo. Se dice igual en los tres flujos; `withBooking` lo amplía a la
 * referencia (booking / BL), que en USA va con el contenedor.
 */
export function containerWindowHint(
  phaseName: string,
  withBooking = false,
): string {
  return `En «${phaseName}» no se asigna contenedor${withBooking ? ' ni referencia (booking / BL)' : ''}: no se puede poner, cambiar ni vaciar mientras siga en esa fase. Lo que ya tiene se conserva.`
}

/** El aviso, o `undefined` si se puede asignar (o no hay fase que mirar). */
export function containerWindowHintFor(
  window: ContainerWindow | null | undefined,
  withBooking = false,
): string | undefined {
  if (!window || window.allowed) {
    return undefined
  }
  return containerWindowHint(window.phaseName, withBooking)
}

/** `true` si en la fase de la entidad no se puede tocar el contenedor. */
export function isContainerLocked(
  window: ContainerWindow | null | undefined,
): boolean {
  return window != null && !window.allowed
}
