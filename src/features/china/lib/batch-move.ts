/**
 * El resultado de mover unidades China de fase por lote, **unidad por unidad**: cuáles se
 * movieron y por qué no las demás. Puro: la action entrega las filas de
 * `change_china_units_state` y acá se traducen a lo que lee quien trabaja la hoja.
 *
 * El conflicto de edición concurrente (`PT409`: «alguien la movió») no es un error de la persona:
 * la unidad ya no está en la fase que veía. Se dice con su propio texto y se marca (`conflict`)
 * para ofrecer «recargar» sin leer la redacción del mensaje de la base (`@/lib/db-conflict`).
 */

import { CONFLICT_SQLSTATE } from '@/lib/db-conflict'
import type { ChinaMoveOutcome } from '../types'

/** Lo que devuelve una fila de `change_china_units_state`. */
export interface ChinaBatchRpcRow {
  unit_id: string
  ok: boolean
  error_code: string | null
  reason: string | null
}

export const CONFLICT_REASON =
  'Alguien la movió antes que vos. Recargá la hoja para ver dónde está ahora.'

export function toMoveOutcomes(
  rows: readonly ChinaBatchRpcRow[],
): ChinaMoveOutcome[] {
  return rows.map((row) => {
    if (row.ok) {
      return {
        unitId: row.unit_id,
        ok: true,
        errorCode: null,
        reason: null,
        conflict: false,
      }
    }
    const conflict = row.error_code === CONFLICT_SQLSTATE
    return {
      unitId: row.unit_id,
      ok: false,
      errorCode: row.error_code || null,
      reason: conflict
        ? CONFLICT_REASON
        : row.reason || 'No se pudo mover esta unidad.',
      conflict,
    }
  })
}

export interface MoveSummary {
  moved: number
  failed: number
  conflicts: number
}

export function summarizeMove(
  outcomes: readonly ChinaMoveOutcome[],
): MoveSummary {
  let moved = 0
  let conflicts = 0
  for (const o of outcomes) {
    if (o.ok) {
      moved += 1
    } else if (o.conflict) {
      conflicts += 1
    }
  }
  return { moved, failed: outcomes.length - moved, conflicts }
}

/** «Se movieron 3 de 5 unidades.» / «Se movió 1 unidad.» — para el toast. */
export function describeSummary(s: MoveSummary): string {
  const total = s.moved + s.failed
  if (s.failed === 0) {
    return s.moved === 1
      ? 'Se movió 1 unidad.'
      : `Se movieron ${s.moved} unidades.`
  }
  if (s.moved === 0) {
    return total === 1
      ? 'No se pudo mover la unidad.'
      : `No se movió ninguna de las ${total} unidades.`
  }
  return `Se ${s.moved === 1 ? 'movió' : 'movieron'} ${s.moved} de ${total} unidades.`
}
