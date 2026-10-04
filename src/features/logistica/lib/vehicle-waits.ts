/**
 * Las esperas de un vehículo a sus repuestos (E2 de `docs/flujos-por-origen.md`, §3.2, §3.4,
 * §3.6): lo que los lectores muestran antes de confirmar un cambio de fase.
 *
 * **No recalcula nada.** Una espera la evalúa la base —`change_vehicle_state` la cuenta con
 * `_vehicle_parts_wait_facts`, la cadena y la bandeja con `_vehicle_parts_wait`— y la lista
 * `vehicle_waits()`, que es lo que entra acá, trae los MISMOS números y el MISMO texto del
 * motivo (`_parts_wait_label`): «Repuestos en «Instalado» (llegaron 2 de 3)», sólo números,
 * nunca descripciones, precios ni proveedores. Lo único que este módulo decide es lo que el
 * espejo de TypeScript siempre decidió: **cuándo frena** (una espera bloqueante con algún
 * repuesto en curso todavía `pending`) y **cómo se une** a lo que falta de documentos y de
 * datos. `vehicle-waits.sql-parity.test.ts` lo contrasta con lo que la base rechazó de verdad.
 *
 * Una espera que NO aplica (el vehículo no tiene proyecto, el proyecto está cerrado, no tiene
 * repuestos en curso, o quien mira no ve el vehículo) no trae fila, y un lector la lee como
 * «cumplida»: es lo que hace la base.
 */

/**
 * Cómo empieza el motivo de una espera de un vehículo a sus repuestos (`_parts_wait_label`,
 * SQL): «Repuestos en «Instalado» (llegaron 2 de 3)». Lo único que TypeScript sabe del texto,
 * para no rotular como «Subir …» algo que no se resuelve subiendo un archivo (la bandeja mezcla
 * documentos, datos y esperas en la misma lista). `vehicle-waits.sql-parity.test.ts` lo mide
 * contra la etiqueta real de la base.
 */
export const PARTS_WAIT_LABEL_PREFIX = 'Repuestos en «'

export function isPartsWaitLabel(label: string): boolean {
  return label.startsWith(PARTS_WAIT_LABEL_PREFIX)
}

/** Una fila de `vehicle_waits()`, ya con los nombres de TypeScript. */
export interface VehicleWaitFact {
  /** La fase que lleva la espera: a la que el vehículo quiere entrar. */
  stateId: string
  /** La fase de Repuestos que hay que esperar. */
  waitStateName: string
  /** `false`: la espera sólo avisa y no frena. */
  isBlocking: boolean
  /** Repuestos en curso del proyecto (los sobrantes de stock no cuentan). */
  total: number
  /** Los que ya llegaron a la fase esperada (la pisaron o están más adelante). */
  arrived: number
  /** Los que terminaron en una fase final sin llegar (un «PERDIDO»): no frenan. */
  ended: number
  /** Los que todavía no llegaron: lo único que frena. */
  pending: number
  /** El motivo, redactado por la base. */
  label: string
}

/** La forma de una fila del RPC (el tipo generado, sin importarlo: lo trae quien lee). */
export interface VehicleWaitRow {
  vehicle_id: string
  state_id: string
  wait_state_name: string
  is_blocking: boolean
  total: number
  arrived: number
  ended: number
  pending: number
  label: string
}

export function toVehicleWaitFact(row: VehicleWaitRow): VehicleWaitFact {
  return {
    stateId: row.state_id,
    waitStateName: row.wait_state_name,
    isBlocking: row.is_blocking,
    total: row.total,
    arrived: row.arrived,
    ended: row.ended,
    pending: row.pending,
    label: row.label,
  }
}

/** Las filas de `vehicle_waits()` agrupadas por vehículo. */
export function groupWaitsByVehicle(
  rows: readonly VehicleWaitRow[],
): Map<string, VehicleWaitFact[]> {
  const out = new Map<string, VehicleWaitFact[]>()
  for (const row of rows) {
    const list = out.get(row.vehicle_id) ?? []
    list.push(toVehicleWaitFact(row))
    out.set(row.vehicle_id, list)
  }
  return out
}

/** ¿Esta espera frena? Bloqueante y con algún repuesto en curso pendiente de llegar. */
export function waitBlocks(fact: VehicleWaitFact): boolean {
  return fact.isBlocking && fact.pending > 0
}

/**
 * Los motivos de las esperas que frenan la entrada a `toStateId`, en el orden en que la base
 * las devolvió (`vehicle_waits` ordena por la fase esperada, igual que el mensaje del rechazo):
 * no se reordena acá, para no depender de dos intercalaciones distintas. `[]` si el llamante
 * no trae esperas.
 */
export function unmetWaitLabels(
  waits: readonly VehicleWaitFact[] | undefined,
  toStateId: string,
): string[] {
  return (waits ?? [])
    .filter((w) => w.stateId === toStateId && waitBlocks(w))
    .map((w) => w.label)
}
