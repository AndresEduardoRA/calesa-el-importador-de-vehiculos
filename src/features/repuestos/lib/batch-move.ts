/**
 * El resultado de mover repuestos de fase por lote, **ítem por ítem**: cuáles se
 * movieron y por qué no los demás. Puro: la action entrega el resultado de la RPC
 * (`change_part_items_state`, una fila por ítem) y acá se traduce a lo que lee
 * quien trabaja la hoja.
 *
 * El conflicto de edición concurrente (`PT409`: «alguien lo movió») no es un
 * error de la persona: el repuesto ya no está en la fase que ella veía. Se dice
 * con su propio texto y se marca (`conflict`) para ofrecer «recargar» sin leer
 * la redacción del mensaje de la base (`@/lib/db-conflict`).
 */

import { CONFLICT_SQLSTATE } from '@/lib/db-conflict'

/** Lo que devuelve una fila de `change_part_items_state`. */
export interface BatchRpcRow {
  item_id: string
  ok: boolean
  error_code: string
  reason: string
}

export interface MoveOutcome {
  itemId: string
  ok: boolean
  /** SQLSTATE de por qué no se movió; `null` si se movió. */
  errorCode: string | null
  /** Qué leer: nada si se movió; el motivo si no. */
  reason: string | null
  /** `PT409`: otra persona lo movió antes. */
  conflict: boolean
}

export const CONFLICT_REASON =
  'Alguien lo movió antes que vos. Recargá la hoja para ver dónde está ahora.'

export function toMoveOutcomes(rows: readonly BatchRpcRow[]): MoveOutcome[] {
  return rows.map((row) => {
    if (row.ok) {
      return {
        itemId: row.item_id,
        ok: true,
        errorCode: null,
        reason: null,
        conflict: false,
      }
    }
    const conflict = row.error_code === CONFLICT_SQLSTATE
    return {
      itemId: row.item_id,
      ok: false,
      errorCode: row.error_code || null,
      reason: conflict
        ? CONFLICT_REASON
        : row.reason || 'No se pudo mover este repuesto.',
      conflict,
    }
  })
}

export interface MoveSummary {
  moved: number
  failed: number
  conflicts: number
}

export function summarizeMove(outcomes: readonly MoveOutcome[]): MoveSummary {
  let moved = 0
  let conflicts = 0
  for (const o of outcomes) {
    if (o.ok) {
      moved += 1
    } else if (o.conflict) {
      conflicts += 1
    }
  }
  return {
    moved,
    failed: outcomes.length - moved,
    conflicts,
  }
}

/** «Se movieron 3 de 5 repuestos.» / «Se movió 1 repuesto.» — para el toast. */
export function describeSummary(s: MoveSummary): string {
  const total = s.moved + s.failed
  if (s.failed === 0) {
    return s.moved === 1
      ? 'Se movió 1 repuesto.'
      : `Se movieron ${s.moved} repuestos.`
  }
  if (s.moved === 0) {
    return total === 1
      ? 'No se pudo mover el repuesto.'
      : `No se movió ninguno de los ${total} repuestos.`
  }
  return `Se ${s.moved === 1 ? 'movió' : 'movieron'} ${s.moved} de ${total} repuestos.`
}
