/**
 * H9 (docs/auditoria-coherencia.md): la marca de fase «Se puede asignar contenedor»
 * (`part_states.allows_container_assignment`) tal como la anticipan la hoja, el drawer y el
 * interruptor «Viaja con el vehículo». Quien la hace cumplir es la base (el trigger
 * `trg_part_items_window_container`, que compara el contenedor EFECTIVO del repuesto de antes con
 * el de después): esto sólo adelanta su rechazo, leyendo la fila de la fase (la configuración) y no
 * una copia de la regla. Puro, sin I/O ni React.
 */

import { isContainerLocked, type ContainerWindow } from '@/lib/container-window'

/** Lo mínimo que se necesita de una fase para leer su marca. */
export interface ContainerWindowState {
  id: string
  name: string
  allowsContainerAssignment: boolean
}

/**
 * La ventana de contenedor de la fase ACTUAL de un repuesto, o `null` si no hay nada que mirar:
 * un repuesto **en stock** (`surplusAt`) está fuera del flujo y la base no lo rechaza nunca, y una
 * fase que no se encuentra no tiene marca que leer.
 */
export function itemContainerWindow(
  item: { stateId: string; surplusAt: string | null },
  states: readonly ContainerWindowState[],
): ContainerWindow | null {
  if (item.surplusAt != null) {
    return null
  }
  const phase = states.find((s) => s.id === item.stateId)
  return phase
    ? { phaseName: phase.name, allowed: phase.allowsContainerAssignment }
    : null
}

/**
 * Un contenedor como lo compara la base (`_container_window_verb`): recortado de espacios
 * (`btrim`) y sin distinguir «vacío» de «ninguno»; mayúsculas y minúsculas sí cuentan.
 */
export function normalizeContainer(raw: unknown): string | null {
  const trimmed = typeof raw === 'string' ? raw.replace(/^ +| +$/g, '') : ''
  return trimmed === '' ? null : trimmed
}

/**
 * Por qué NO se puede pasar un repuesto a «Viaja con el vehículo» en la fase en la que está, o
 * `undefined` si se puede.
 *
 * La regla (la de la base, migración `20261005120000`): pasar a `vehicle` vacía las columnas
 * propias y el repuesto pasa a ver el contenedor del vehículo, así que el contenedor efectivo
 * cambia si el propio y el del vehículo difieren (recortados; vacío = ninguno). Con la marca de la
 * fase apagada eso se rechaza; si los dos coinciden —también «ninguno» y «ninguno»— no cambia
 * nada y pasa. Lo que no se mira acá, porque la base tampoco lo frena:
 *
 *  · **separarlo** (`own`): copia el contenedor del vehículo, el efectivo no cambia;
 *  · un repuesto en stock (la ventana llega `null`);
 *  · con la marca encendida.
 */
export function travelsWithVehicleLockReason(input: {
  /** Cómo viaja hoy el repuesto. */
  follows: 'own' | 'vehicle'
  /** El contenedor PROPIO del repuesto (con `follows = 'own'` es el de `values.container`). */
  ownContainer: unknown
  /** El contenedor del vehículo (o de la unidad China) del proyecto; `null` = ninguno. */
  vehicleContainer: string | null
  window: ContainerWindow | null
}): string | undefined {
  if (input.follows === 'vehicle' || !isContainerLocked(input.window)) {
    return undefined
  }
  const own = normalizeContainer(input.ownContainer)
  const vehicle = normalizeContainer(input.vehicleContainer)
  if (own === vehicle) {
    return undefined
  }
  const phase = input.window?.phaseName ?? ''
  const head = `En «${phase}» no se asigna contenedor, así que no se puede pasar a «Viaja con el vehículo»:`
  const tail =
    'Se puede cuando el repuesto y el vehículo tienen el mismo contenedor, o en una fase donde se asigne.'
  if (own != null && vehicle == null) {
    return `${head} el repuesto perdería su contenedor «${own}» (el vehículo no tiene ninguno). ${tail}`
  }
  if (own == null && vehicle != null) {
    return `${head} el repuesto pasaría a tener el contenedor «${vehicle}» del vehículo. ${tail}`
  }
  return `${head} el repuesto cambiaría su contenedor «${own}» por el «${vehicle}» del vehículo. ${tail}`
}
