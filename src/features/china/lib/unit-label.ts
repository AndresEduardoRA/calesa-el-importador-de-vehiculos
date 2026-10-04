/**
 * El rótulo de una unidad China para mostrarla donde no es la protagonista (el selector de un
 * proyecto de repuestos, su cabecera, las hojas): el modelo, y «Unidad 2 de 3» cuando la venta cubre
 * más de una (docs/flujos-por-origen.md §2.2, §3.1). Dos unidades de la misma venta nacen iguales
 * —mismo modelo, cliente y fase—: el lugar es lo que las distingue.
 *
 * Puro: sin I/O ni React.
 */

import type { UnitOrdinal } from '../types'
import { describeOrdinal } from './unit-ordinal'

export function unitLabel(
  modelLabel: string,
  ordinal: UnitOrdinal | null | undefined,
): string {
  return ordinal && ordinal.total > 1
    ? `${modelLabel} · ${describeOrdinal(ordinal)}`
    : modelLabel
}
