/**
 * Lo que la cotización dice de sus unidades China (docs/flujos-por-origen.md §2.2, §2.7). Puro: sin
 * I/O ni React; lo usan el bloque «Unidades China» del drawer, el rótulo del monto y los tests.
 */

import type { QuoteChinaUnit } from '../types'

/** El tope que el panel ofrece al anotar cuántas unidades cubre una venta (la acción vuelve a validarlo). */
export const MAX_QUOTE_UNITS = 500

/** Cuántas unidades faltan por crear: lo que cubre la venta menos las que ya tiene. Nunca negativo. */
export function remainingUnits(declared: number, created: number): number {
  return Math.max(0, declared - created)
}

/** «Unidades China: 2 de 3» — lo que se ve con `china.unit.read`. */
export function describeProgress(created: number, declared: number): string {
  return `Unidades China: ${created} de ${declared}`
}

/**
 * El rótulo del monto de una venta de varias unidades: **el monto es por unidad** (decisión #9 de §14).
 * Con una sola unidad (o sin cantidad anotada) no se rotula nada: la cotización dice lo que siempre dijo.
 */
export function perUnitLabel(declared: number): string | null {
  return declared > 1 ? `por unidad × ${declared}` : null
}

/** «Esta venta cubre 3 unidades.» — lo que se ve sin `china.unit.read` (la cantidad es de la cotización). */
export function describeCoverage(declared: number): string {
  return declared === 1
    ? 'Esta venta cubre 1 unidad.'
    : `Esta venta cubre ${declared} unidades.`
}

/**
 * Qué cantidad se propone al crear: todo lo que falta. Editable hacia abajo (se pueden crear 2 hoy y
 * 1 cuando llegue el otro embarque), nunca por encima de lo que falta.
 */
export function clampCreateCount(value: number, remaining: number): number {
  if (!Number.isFinite(value)) {
    return Math.max(1, remaining)
  }
  return Math.min(Math.max(1, Math.trunc(value)), Math.max(1, remaining))
}

/** Las unidades en el orden en que se dieron de alta, con su lugar «k de N». */
export function sortByOrdinal(
  units: readonly QuoteChinaUnit[],
): QuoteChinaUnit[] {
  return [...units].sort((a, b) => a.ordinal.position - b.ordinal.position)
}
