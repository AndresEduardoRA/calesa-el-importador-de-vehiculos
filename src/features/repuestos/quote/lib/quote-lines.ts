/**
 * Las líneas de una cotización de repuestos tal como las maneja la pantalla (B10b de
 * `docs/DECISIONES.md` › «Repuestos»): lo que el usuario tecleó, lo que el motor calcula a
 * partir de eso y lo que se guarda. Puro: sin I/O ni React, sobre el `QuoteSnapshot` de
 * la cotización (nunca la configuración viva).
 *
 * Lo tecleado es poco: la descripción, el tipo de pieza, el costo y —sólo si se pisan—
 * la logística y la caja. Todo lo demás (lo sugerido, lo usado, el total) lo calcula el
 * motor, y **lo calcula siempre la acción** con la foto que guardó la base: el total que
 * ve el usuario en la pantalla es una vista previa, no el dato.
 */

import {
  costWithFactor,
  fromCents,
  resolveLine,
  sumAmounts,
  toCents,
  type MissingAmount,
  type QuoteBlock,
  type ResolvedLine,
} from './quote-engine'
import type { QuoteSnapshot } from './quote-snapshot'

/** Lo más largo que puede ser la descripción (el límite de `part_items.description`). */
export const MAX_DESCRIPTION = 300

/** Lo más grande que cabe en un `numeric(12,2)`, con margen para el total. */
export const MAX_AMOUNT = 99_999_999

/** Una línea en la pantalla. */
export interface DraftLine {
  /** Identidad estable en la pantalla (el id de la base o uno temporal). */
  key: string
  /** El id de la base; `null` mientras la línea no se guardó. */
  id: string | null
  block: QuoteBlock
  description: string
  partTypeId: string | null
  /** `null` = todavía sin costo (una fila recién agregada): no se puede calcular ni guardar. */
  cost: number | null
  /** Lo que se escribió a mano; `null` = usar lo sugerido. */
  logisticsOverride: number | null
  boxOverride: number | null
}

/** Una línea ya calculada, con las columnas intermedias de la planilla. */
export interface LineView extends ResolvedLine {
  /** Falta el costo: nada de lo demás se puede calcular todavía. */
  missingCost: boolean
  /** «Costo × factor» (columna de los importados); `null` sin costo. */
  costWithFactor: number | null
  /** «Total» de un local antes del recargo; `null` mientras falte un monto, y en un importado. */
  subtotal: number | null
}

export function viewLine(snapshot: QuoteSnapshot, line: DraftLine): LineView {
  const resolved = resolveLine(snapshot, {
    block: line.block,
    partTypeId: line.partTypeId,
    cost: line.cost ?? Number.NaN,
    logisticsOverride: line.logisticsOverride,
    boxOverride: line.boxOverride,
  })
  const cost = line.cost
  return {
    ...resolved,
    missingCost: cost == null,
    costWithFactor: cost == null ? null : costWithFactor(snapshot, cost),
    subtotal:
      line.block === 'import' ||
      cost == null ||
      resolved.logisticsUsed == null ||
      resolved.boxUsed == null
        ? null
        : sumAmounts(cost, resolved.logisticsUsed, resolved.boxUsed),
  }
}

export interface BlockSummary {
  /** Cuántas líneas tiene el bloque. */
  lines: number
  /** La suma de los totales que ya se pueden calcular. */
  total: number
  /** La suma de los «Total» de un local antes del recargo (en un importado, igual a `total`). */
  subtotal: number
  /** Cuántas líneas todavía no tienen total (les falta el costo, la logística o la caja). */
  incomplete: number
}

/** El total de un bloque: las líneas sin total no suman, y se cuentan aparte. */
export function summarizeBlock(views: readonly LineView[]): BlockSummary {
  let total = 0
  let subtotal = 0
  let incomplete = 0
  for (const v of views) {
    if (v.total == null) {
      incomplete += 1
      continue
    }
    total += toCents(v.total)
    subtotal += toCents(v.subtotal ?? v.total)
  }
  return {
    lines: views.length,
    total: fromCents(total),
    subtotal: fromCents(subtotal),
    incomplete,
  }
}

/** Qué le falta a una línea, en castellano, para el aviso de «no se puede aceptar». */
export function describeMissing(view: LineView): string | null {
  if (view.missingCost) {
    return 'el costo'
  }
  const missing: MissingAmount[] = view.missing
  if (missing.length === 0) {
    return null
  }
  return missing
    .map((m) => (m === 'logistics' ? 'la logística' : 'la caja'))
    .join(' y ')
}

/** Un monto tecleado a centavos: la columna es `numeric(12,2)`. */
export function roundAmount(n: number): number {
  return fromCents(toCents(n))
}

/** Lo que viaja a la acción por cada línea: lo tecleado, nunca un total. */
export interface LineSaveInput {
  id: string | null
  block: QuoteBlock
  description: string
  partTypeId: string | null
  cost: number | null
  logisticsOverride: number | null
  boxOverride: number | null
}

export function toSaveInput(line: DraftLine): LineSaveInput {
  return {
    id: line.id,
    block: line.block,
    description: line.description,
    partTypeId: line.partTypeId,
    cost: line.cost,
    logisticsOverride: line.logisticsOverride,
    boxOverride: line.boxOverride,
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function amountError(label: string, value: number | null): string | null {
  if (value == null) {
    return null
  }
  if (!Number.isFinite(value) || value < 0 || value > MAX_AMOUNT) {
    return `${label}: tiene que ser un monto entre 0 y ${MAX_AMOUNT.toLocaleString('es-BO')}.`
  }
  return null
}

/**
 * Valida las líneas antes de ir a la base (los CHECK de `part_quote_lines`, para decir
 * el problema en castellano y nombrando la línea). `null` = están bien. Una línea sin
 * costo no se guarda: es una fila a medio escribir.
 */
export function validateLineInputs(
  lines: readonly LineSaveInput[],
): string | null {
  for (const [index, line] of lines.entries()) {
    const name = line.description.trim() || `la línea ${index + 1}`
    if (line.block !== 'import' && line.block !== 'local') {
      return 'El bloque de una línea no es válido. Recargá la página.'
    }
    if (line.id != null && !UUID_RE.test(line.id)) {
      return 'Una línea no es válida. Recargá la página.'
    }
    if (line.partTypeId != null && !UUID_RE.test(line.partTypeId)) {
      return 'El tipo de pieza de una línea no es válido. Recargá la página.'
    }
    if (line.description.trim() === '') {
      return `La línea ${index + 1} no tiene descripción.`
    }
    if (line.description.trim().length > MAX_DESCRIPTION) {
      return `«${name.slice(0, 40)}…»: la descripción admite hasta ${MAX_DESCRIPTION} caracteres.`
    }
    if (line.cost == null) {
      return `Falta el costo de «${name}»: escribilo o borrá la línea.`
    }
    const problem =
      amountError(`Costo de «${name}»`, line.cost) ??
      amountError(`Logística de «${name}»`, line.logisticsOverride) ??
      amountError(`Caja de «${name}»`, line.boxOverride)
    if (problem) {
      return problem
    }
  }
  return null
}

/** Las columnas de `part_quote_lines` que calcula el motor, listas para escribir. */
export interface ResolvedColumns {
  cost: number
  logistics_suggested: number | null
  logistics_used: number | null
  box_suggested: number | null
  box_used: number | null
  total: number | null
}

/**
 * Lo que se guarda de una línea: el motor sobre la foto de la cotización. Es la única
 * cuenta que escribe `total`; la pantalla la repite para mostrarla.
 */
export function resolveForSave(
  snapshot: QuoteSnapshot,
  line: LineSaveInput,
): ResolvedColumns {
  const cost = line.cost ?? 0
  const resolved = resolveLine(snapshot, {
    block: line.block,
    partTypeId: line.partTypeId,
    cost,
    logisticsOverride: line.logisticsOverride,
    boxOverride: line.boxOverride,
  })
  return {
    cost,
    logistics_suggested: resolved.logisticsSuggested,
    logistics_used: resolved.logisticsUsed,
    box_suggested: resolved.boxSuggested,
    box_used: resolved.boxUsed,
    total: resolved.total,
  }
}

/**
 * La base guarda lo **usado** y lo **sugerido**; para volver a abrir la cotización hace
 * falta saber qué se pisó: un usado que difiere del sugerido es un valor escrito a mano;
 * si son iguales, el motor lo vuelve a dar solo.
 */
export function overrideOf(
  used: number | null,
  suggested: number | null,
): number | null {
  return used != null && used !== suggested ? used : null
}
