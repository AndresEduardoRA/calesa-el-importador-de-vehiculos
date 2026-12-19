/**
 * El motor del cotizador de repuestos (B10 de `docs/DECISIONES.md` › «Repuestos»).
 * Puro: sin I/O, sin React y **sin tocar la configuración viva** —trabaja sobre el
 * `QuoteSnapshot` de la cotización—, así que la misma cotización da el mismo total
 * aunque después cambien los tramos, las cajas o los factores.
 *
 * Las dos fórmulas (cada bloque tiene la suya):
 *
 *  · IMPORTADO   total = costo × factor + logística + caja
 *  · LOCAL       total = (costo + logística + caja) × (1 + recargo), con el redondeo
 *                del snapshot (`none`: con centavos; `integer`: al entero más cercano,
 *                la mitad hacia arriba — la planilla: 114,4 → 114; 280,8 → 281)
 *
 * La logística sale del tramo del costo; la caja, del monto del tipo de pieza si lo
 * tiene y, si no, hay que elegir un tamaño estándar o escribirla. Los dos valores se
 * pisan a mano a menudo (un Fender de 240 lleva logística 80 aunque la tabla da 40),
 * así que cada línea guarda lo **sugerido** y lo **usado**.
 *
 * Lo que NO tiene valor sugerido queda vacío y se pide: la logística de un costo por
 * encima del último tramo, y la caja de un tipo sin monto. Mientras falte algo el total
 * es `null`: nada se inventa. Un costo 0 SÍ tiene logística: el «0 – 100» de la planilla
 * incluye el 0, y una pieza que trae el cliente («Prov. Cliente») cuesta 0 y paga
 * logística y caja igual.
 *
 * La cuenta es en CENTAVOS ENTEROS (y el factor en diezmilésimas, como lo guarda la
 * base: `numeric(8,4)`): ni 1,15 ni 0,04 ni 28,75 viajan por coma flotante, y un total
 * que cae justo en la mitad de un centavo se redondea siempre igual.
 */

import type { QuoteSnapshot } from './quote-snapshot'

export type QuoteBlock = 'import' | 'local'

export const QUOTE_BLOCKS: readonly QuoteBlock[] = ['import', 'local']

/** Un monto (2 decimales como mucho) en centavos enteros. */
export function toCents(amount: number): number {
  return Math.round(amount * 100)
}

/** Centavos enteros a monto: `7875` → `78.75` (el decimal más cercano, no una resta). */
export function fromCents(cents: number): number {
  return cents / 100
}

/** La razón (1,15; 0,04) en diezmilésimas enteras: la precisión de `numeric(8,4)`. */
function toRate(ratio: number): number {
  return Math.round(ratio * 10000)
}

/**
 * La logística que da la tabla para un costo: el tramo `(min, max]` que lo contiene
 * (el límite superior es del tramo: 100 → el primero; 100,01 → el siguiente). **El tramo
 * más bajo, además, incluye su límite inferior** (el «0 – 100» de la planilla incluye el
 * 0: un costo 0 paga el primer tramo). `null` si no hay tramo: por encima del último,
 * por debajo del primero, o un costo que no es un número no negativo.
 */
export function suggestLogistics(
  snapshot: QuoteSnapshot,
  cost: number,
): number | null {
  const cents = toCents(cost)
  if (!Number.isFinite(cost) || cents < 0) {
    return null
  }
  const lowest = Math.min(...snapshot.brackets.map((b) => toCents(b.minCost)))
  const bracket = snapshot.brackets.find((b) => {
    const min = toCents(b.minCost)
    return (
      (min < cents || (min === lowest && min === cents)) &&
      cents <= toCents(b.maxCost)
    )
  })
  return bracket ? bracket.amount : null
}

/** La caja del tipo de pieza, o `null` si el tipo no tiene monto en el snapshot. */
export function suggestBox(
  snapshot: QuoteSnapshot,
  partTypeId: string | null,
): number | null {
  if (partTypeId == null) {
    return null
  }
  const rate = snapshot.boxRates.find((r) => r.partTypeId === partTypeId)
  return rate ? rate.amount : null
}

/** Los tamaños estándar entre los que se elige una caja sin monto por tipo. */
export function boxSizeOptions(snapshot: QuoteSnapshot): readonly number[] {
  return snapshot.boxSizes
}

export interface LineAmounts {
  block: QuoteBlock
  cost: number
  logistics: number | null
  box: number | null
}

/**
 * El total de una línea con los montos que se usan. `null` si falta la logística o la
 * caja (o el costo no es un número): nada se calcula con un hueco.
 */
export function computeTotal(
  snapshot: QuoteSnapshot,
  line: LineAmounts,
): number | null {
  if (
    !Number.isFinite(line.cost) ||
    line.logistics == null ||
    line.box == null
  ) {
    return null
  }
  const cost = toCents(line.cost)
  const logistics = toCents(line.logistics)
  const box = toCents(line.box)

  if (line.block === 'import') {
    const factor = toRate(snapshot.settings.importFactor)
    return fromCents(Math.round((cost * factor) / 10000) + logistics + box)
  }

  const surcharge = 10000 + toRate(snapshot.settings.localSurcharge)
  const cents = Math.round(((cost + logistics + box) * surcharge) / 10000)
  return snapshot.settings.localRounding === 'integer'
    ? Math.round(cents / 100)
    : fromCents(cents)
}

/**
 * «Costo × factor» de la planilla (la columna de los importados): el costo por el factor,
 * con centavos. Es el primer sumando del total de un importado.
 */
export function costWithFactor(snapshot: QuoteSnapshot, cost: number): number {
  return fromCents(
    Math.round(
      (toCents(cost) * toRate(snapshot.settings.importFactor)) / 10000,
    ),
  )
}

/**
 * «Total» de un local en la planilla: costo + logística + caja, ANTES del recargo (la
 * columna siguiente, «Total + recargo», es la que `computeTotal` devuelve).
 */
export function sumAmounts(
  cost: number,
  logistics: number,
  box: number,
): number {
  return fromCents(toCents(cost) + toCents(logistics) + toCents(box))
}

export type MissingAmount = 'logistics' | 'box'

export interface LineInput {
  block: QuoteBlock
  partTypeId: string | null
  cost: number
  /** Lo que se escribió a mano; `null` = usar lo sugerido. */
  logisticsOverride: number | null
  boxOverride: number | null
}

export interface ResolvedLine {
  logisticsSuggested: number | null
  logisticsUsed: number | null
  /** Lo usado no es lo sugerido (se pisó, o se escribió donde no había sugerencia). */
  logisticsModified: boolean
  boxSuggested: number | null
  boxUsed: number | null
  boxModified: boolean
  /** `null` mientras falte algún monto. */
  total: number | null
  /** Qué falta para poder calcular: la celda «pide el monto». */
  missing: MissingAmount[]
}

/**
 * Una línea completa: los valores sugeridos del snapshot, los que se usan (el pisado
 * a mano gana) y el total. Es lo que se guarda en `part_quote_lines`
 * (`logistics_suggested`, `logistics_used`, `box_suggested`, `box_used`, `total`).
 */
export function resolveLine(
  snapshot: QuoteSnapshot,
  input: LineInput,
): ResolvedLine {
  const logisticsSuggested = suggestLogistics(snapshot, input.cost)
  const boxSuggested = suggestBox(snapshot, input.partTypeId)
  const logisticsUsed = input.logisticsOverride ?? logisticsSuggested
  const boxUsed = input.boxOverride ?? boxSuggested

  const missing: MissingAmount[] = []
  if (logisticsUsed == null) {
    missing.push('logistics')
  }
  if (boxUsed == null) {
    missing.push('box')
  }

  return {
    logisticsSuggested,
    logisticsUsed,
    logisticsModified:
      logisticsUsed != null && logisticsUsed !== logisticsSuggested,
    boxSuggested,
    boxUsed,
    boxModified: boxUsed != null && boxUsed !== boxSuggested,
    total: computeTotal(snapshot, {
      block: input.block,
      cost: input.cost,
      logistics: logisticsUsed,
      box: boxUsed,
    }),
    missing,
  }
}
