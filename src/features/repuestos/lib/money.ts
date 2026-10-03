/**
 * La plata de repuestos: cada monto lleva su moneda (USD o BOB, decisión #9 de
 * §14) y **nunca se restan monedas distintas**. Todo lo de este archivo es puro
 * y sin React: lo comparten la hoja de pedidos, el detalle del proyecto y la
 * hoja de compras.
 *
 *  · Los totales y el margen se calculan **por moneda** (`sumByCurrency`,
 *    `marginByCurrency`): un proyecto con precios en USD y compras en BOB tiene
 *    dos filas, no una resta.
 *  · Un total convertido es **aparte y aproximado** (`approxTotalUsd`): sólo
 *    existe si la app tiene un tipo de cambio configurado, y siempre lleva la
 *    tasa que se usó. La base no convierte nada.
 */

import type { PartCurrency } from '@/types/database'

export type { PartCurrency }

/** Las monedas que admite la base (`CHECK (… IN ('USD','BOB'))`); la UI ofrece USD primero. */
export const PART_CURRENCIES = ['USD', 'BOB'] as const

/** La moneda por defecto de la UI y de la base. */
export const DEFAULT_CURRENCY: PartCurrency = 'USD'

export function isPartCurrency(value: unknown): value is PartCurrency {
  return value === 'USD' || value === 'BOB'
}

/** Las opciones de un selector de moneda. */
export const CURRENCY_OPTIONS: readonly { value: string; label: string }[] =
  PART_CURRENCIES.map((c) => ({ value: c, label: c }))

const AMOUNT = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Un monto con su moneda: «USD 1.234,50», «BOB 120,00». */
export function formatAmount(amount: number, currency: PartCurrency): string {
  return `${currency} ${AMOUNT.format(amount)}`
}

/** Plata por moneda: una moneda sin movimientos no figura. */
export type MoneyByCurrency = Partial<Record<PartCurrency, number>>

interface Money {
  amount: number | null
  currency: PartCurrency
}

/**
 * Suma los montos de cada moneda por separado. Un monto sin cargar (`null`) no
 * suma y no cuenta como cero; con redondeo a centavos para no arrastrar el ruido
 * del punto flotante (0,1 + 0,2).
 */
export function sumByCurrency(rows: readonly Money[]): MoneyByCurrency {
  const totals: MoneyByCurrency = {}
  for (const row of rows) {
    if (row.amount == null) {
      continue
    }
    totals[row.currency] =
      Math.round(((totals[row.currency] ?? 0) + row.amount) * 100) / 100
  }
  return totals
}

/** Las monedas con movimientos, en el orden fijo USD → BOB. */
export function currenciesOf(totals: MoneyByCurrency): PartCurrency[] {
  return PART_CURRENCIES.filter((c) => totals[c] != null)
}

/** «USD 100,00 · BOB 50,00», o `null` si no hay nada que mostrar. */
export function formatTotals(totals: MoneyByCurrency): string | null {
  const parts = currenciesOf(totals).map((c) => formatAmount(totals[c] ?? 0, c))
  return parts.length > 0 ? parts.join(' · ') : null
}

/** Una fila del margen tal como la devuelve `part_projects_margin`. */
export interface MarginRow {
  currency: PartCurrency
  /** Σ de los precios al cliente de los repuestos (el total de cada línea). */
  sales: number
  /** Σ de los totales de las compras. */
  purchases: number
  /** Σ de los pagos del cliente. */
  payments: number
  /** `sales − purchases`, en la misma moneda. */
  margin: number
}

/** Ordena las filas del margen USD → BOB. */
export function sortMarginRows(rows: readonly MarginRow[]): MarginRow[] {
  return [...rows].sort(
    (a, b) =>
      PART_CURRENCIES.indexOf(a.currency) - PART_CURRENCIES.indexOf(b.currency),
  )
}

/**
 * El margen de **una** moneda a partir de precios y compras ya sumados. Es la
 * misma cuenta que hace `part_projects_margin`; la hoja la usa para repetirla
 * sin otra ida a la base cuando sólo cambió una celda.
 */
export function marginByCurrency(
  sales: MoneyByCurrency,
  purchases: MoneyByCurrency,
  payments: MoneyByCurrency = {},
): MarginRow[] {
  return PART_CURRENCIES.filter(
    (c) => sales[c] != null || purchases[c] != null || payments[c] != null,
  ).map((currency) => {
    const s = sales[currency] ?? 0
    const p = purchases[currency] ?? 0
    return {
      currency,
      sales: s,
      purchases: p,
      payments: payments[currency] ?? 0,
      margin: Math.round((s - p) * 100) / 100,
    }
  })
}

/**
 * El tipo de cambio configurado en la app, para el total convertido: bolivianos
 * por un dólar, con el nombre que el dueño le dio y cuándo se actualizó. `null`
 * (no hay) = no se convierte nada.
 */
export interface PartsExchangeRate {
  /** Bs por USD. Siempre > 0. */
  rate: number
  /** El nombre configurado de esa tasa («Paralelo», «Unificado»…). */
  label: string
  /** Cuándo cambió por última vez, ISO; `null` si no hay registro. */
  updatedAt: string | null
}

/** ¿Es una tasa que se puede dividir? */
export function isUsableRate(rate: number | null | undefined): rate is number {
  return rate != null && Number.isFinite(rate) && rate > 0
}

/**
 * Todo `totals` expresado en dólares, **aproximado**: los USD tal cual y los BOB
 * divididos por la tasa. `null` cuando no hay tasa o no hay nada que convertir
 * (una sola moneda no necesita un total aparte). Nunca reemplaza a las filas por
 * moneda: las acompaña, con la tasa a la vista.
 */
export function approxTotalUsd(
  totals: MoneyByCurrency,
  rate: number | null | undefined,
): number | null {
  if (!isUsableRate(rate)) {
    return null
  }
  if (totals.USD == null || totals.BOB == null) {
    return null
  }
  return Math.round((totals.USD + totals.BOB / rate) * 100) / 100
}

/** El texto que acompaña a un total convertido: aproximado y con la tasa usada. */
export function describeRate(rate: PartsExchangeRate): string {
  const value = AMOUNT.format(rate.rate)
  return `aprox., a Bs ${value} por USD (${rate.label})`
}
