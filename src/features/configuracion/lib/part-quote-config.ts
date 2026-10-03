/**
 * La configuración del cotizador de repuestos (B9, docs/repuestos-y-flujos.md
 * §9.1): el modelo que comparten la query, las actions y la sección de
 * `/configuracion/cotizacion`. Puro: sin I/O ni React.
 *
 * Qué se valida acá y qué no. La base manda (CHECK, EXCLUDE, el trigger del solape):
 * esto sólo repite los CHECK de forma para avisar **antes** de ir a la base y para
 * que la action falle con un mensaje en castellano, nunca para decidir. El solape
 * entre tramos **no** se repite: lo dice la base nombrando el tramo en conflicto.
 */

import type { PartCurrency } from '@/types/database'
import {
  DEFAULT_CURRENCY,
  formatAmount,
  isPartCurrency,
} from '@/features/repuestos/lib/money'
import {
  isLocalRounding,
  type LocalRounding,
} from '@/features/repuestos/quote/lib/quote-snapshot'

export { DEFAULT_CURRENCY, isPartCurrency }
export type { LocalRounding, PartCurrency }

/** Una versión de la configuración (`part_quote_settings`: sólo se agregan filas). */
export interface QuoteSettingsVersion {
  id: number
  /** El multiplicador sobre el costo de un importado: ×1,15 se guarda como 1.15. */
  importFactor: number
  /** El recargo sobre (costo + logística + caja) de un local: +4 % se guarda como 0.04. */
  localSurcharge: number
  /** Cómo se redondea el total de una línea local (la planilla: al entero). */
  localRounding: LocalRounding
  createdAt: string
  /** Quién la cargó (`null` si esa persona ya no existe). */
  createdByName: string | null
}

/** Un tramo de logística: «más de `minCost` y hasta `maxCost` inclusive» → `amount`. */
export interface LogisticsBracket {
  id: string
  minCost: number
  maxCost: number
  amount: number
  currency: PartCurrency
  isActive: boolean
}

/** La caja de un tipo de pieza, en una moneda. */
export interface BoxRate {
  id: string
  partTypeId: string
  partTypeName: string
  amount: number
  currency: PartCurrency
}

/** Un tamaño de caja estándar (`part_box_sizes`): la lista de donde sale la caja de un tipo sin monto. */
export interface BoxSize {
  id: string
  amount: number
  currency: PartCurrency
  isActive: boolean
}

/** Un tipo de pieza que se puede elegir para una caja. */
export interface BoxPartType {
  id: string
  name: string
  isActive: boolean
}

/** Todo lo que dibuja la sección «Repuestos». */
export interface PartQuoteConfig {
  /** La vigente (la última), o `null`: el cotizador muestra «Falta configurar…». */
  current: QuoteSettingsVersion | null
  /** Las últimas versiones, de la más nueva a la más vieja. */
  history: QuoteSettingsVersion[]
  brackets: LogisticsBracket[]
  boxRates: BoxRate[]
  boxSizes: BoxSize[]
  partTypes: BoxPartType[]
}

/** ¿Hay configuración para cotizar? Sólo cuenta la fila de factores: los tramos y las cajas pueden faltar. */
export function isQuoteConfigured(config: {
  current: QuoteSettingsVersion | null
}): boolean {
  return config.current != null
}

const NUMBER = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

/** «100», «100,5»: un límite de tramo sin ceros de más. */
export function formatBound(n: number): string {
  return NUMBER.format(n)
}

/**
 * «Más de 100 hasta 200»: el límite superior pertenece al tramo. El tramo más
 * bajo (`lowest`) incluye además su límite inferior: «Desde 0 hasta 100».
 */
export function describeBracket(
  b: Pick<LogisticsBracket, 'minCost' | 'maxCost'>,
  opts: { lowest?: boolean } = {},
): string {
  if (opts.lowest) {
    return `Desde ${formatBound(b.minCost)} hasta ${formatBound(b.maxCost)}`
  }
  return `Más de ${formatBound(b.minCost)} hasta ${formatBound(b.maxCost)}`
}

/** «×1,15» */
export function formatFactor(n: number): string {
  return `×${new Intl.NumberFormat('es-BO', { maximumFractionDigits: 4 }).format(n)}`
}

/** «4 %» */
export function formatSurcharge(n: number): string {
  return `${new Intl.NumberFormat('es-BO', { maximumFractionDigits: 2 }).format(
    Math.round(n * 10000) / 100,
  )} %`
}

export { formatAmount }

/**
 * El límite inferior que se propone para un tramo nuevo: el superior más alto
 * de los activos de esa moneda (los tramos van uno a continuación del otro), o 0.
 */
export function suggestedMinCost(
  brackets: readonly LogisticsBracket[],
  currency: PartCurrency,
): number {
  let top = 0
  for (const b of brackets) {
    if (b.isActive && b.currency === currency && b.maxCost > top) {
      top = b.maxCost
    }
  }
  return top
}

export interface BracketInput {
  minCost: number
  maxCost: number
  amount: number
  currency: PartCurrency
  isActive: boolean
}

/** Los CHECK de `part_logistics_brackets`, con su mensaje. `null` = válido. */
export function validateBracket(input: BracketInput): string | null {
  if (
    !Number.isFinite(input.minCost) ||
    !Number.isFinite(input.maxCost) ||
    !Number.isFinite(input.amount)
  ) {
    return 'Los límites y el monto tienen que ser números.'
  }
  if (!isPartCurrency(input.currency)) {
    return 'La moneda tiene que ser USD o BOB.'
  }
  if (input.minCost < 0) {
    return 'El límite inferior no puede ser negativo.'
  }
  if (input.maxCost <= input.minCost) {
    return 'El límite superior tiene que ser mayor que el inferior.'
  }
  if (input.amount < 0) {
    return 'El monto de logística no puede ser negativo.'
  }
  return null
}

export interface BoxRateInput {
  partTypeId: string
  amount: number
  currency: PartCurrency
}

/** Los CHECK de `part_type_box_rates`. `null` = válido. */
export function validateBoxRate(input: BoxRateInput): string | null {
  if (!input.partTypeId) {
    return 'Elegí el tipo de pieza.'
  }
  if (!Number.isFinite(input.amount) || input.amount < 0) {
    return 'El monto de la caja tiene que ser un número, y no puede ser negativo.'
  }
  if (!isPartCurrency(input.currency)) {
    return 'La moneda tiene que ser USD o BOB.'
  }
  return null
}

export interface QuoteSettingsInput {
  importFactor: number
  localSurcharge: number
  localRounding: LocalRounding
}

/** Las opciones del redondeo de los locales, tal como se ofrecen en la pantalla. */
export const LOCAL_ROUNDING_OPTIONS: readonly {
  value: LocalRounding
  label: string
}[] = [
  { value: 'none', label: 'Sin redondeo (con centavos)' },
  { value: 'integer', label: 'Al entero más cercano' },
]

export function describeRounding(rounding: LocalRounding): string {
  return (
    LOCAL_ROUNDING_OPTIONS.find((o) => o.value === rounding)?.label ?? rounding
  )
}

export interface BoxSizeInput {
  amount: number
  currency: PartCurrency
  isActive: boolean
}

/** Los CHECK de `part_box_sizes`. `null` = válido. */
export function validateBoxSize(input: BoxSizeInput): string | null {
  if (!Number.isFinite(input.amount) || input.amount < 0) {
    return 'El tamaño de caja tiene que ser un número, y no puede ser negativo.'
  }
  if (!isPartCurrency(input.currency)) {
    return 'La moneda tiene que ser USD o BOB.'
  }
  return null
}

/** Los CHECK de `part_quote_settings`. `null` = válido. */
export function validateQuoteSettings(
  input: QuoteSettingsInput,
): string | null {
  if (!Number.isFinite(input.importFactor) || input.importFactor <= 0) {
    return 'El factor de los importados tiene que ser mayor que 0 (×1,15 se carga como 1,15).'
  }
  if (!Number.isFinite(input.localSurcharge) || input.localSurcharge < 0) {
    return 'El recargo de los locales no puede ser negativo (4 % se carga como 4).'
  }
  if (!isLocalRounding(input.localRounding)) {
    return 'El redondeo de los locales no es válido.'
  }
  return null
}

/**
 * Lo que dice la base cuando un tramo choca con otro. El trigger responde con
 * `HINT 'tramo_solapado'` y un texto que nombra el tramo en conflicto; el EXCLUDE
 * (dos altas simultáneas) responde con el texto crudo de Postgres, que no se muestra.
 */
export const BRACKET_OVERLAP_HINT = 'tramo_solapado'

export const BRACKET_OVERLAP_FALLBACK =
  'Otra persona cargó un tramo que se solapa con éste hace un instante. Recargá la tabla y volvé a intentarlo.'
