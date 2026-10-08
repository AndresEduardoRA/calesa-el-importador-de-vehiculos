import { fmtBob, fmtUsd } from '@/lib/utils'
import {
  flowFieldLabel,
  formatThresholdPct,
} from '@/features/configuracion/lib/flow-fields'

/**
 * La chapería de un vehículo USA, como la devuelve `vehicle_bodywork_status` (paso 2 de
 * «chapería, llegadas y vencimientos», docs/DECISIONES.md 2026-10-08). Helpers PUROS: el estado
 * de la tarjeta, los textos y las carátulas. Lo que cuenta como «pagado» NO se decide acá —lo
 * decide `_vehicle_bodywork_truth` en SQL, una sola vez—; esto sólo lo redacta.
 */

export type BodyworkCurrency = 'USD' | 'BOB'

export const BODYWORK_CURRENCIES: readonly BodyworkCurrency[] = ['USD', 'BOB']

export function isBodyworkCurrency(v: unknown): v is BodyworkCurrency {
  return v === 'USD' || v === 'BOB'
}

/** Los montos: sólo llegan a quien hoy lee esos pagos (`can_read_amounts`). */
export interface BodyworkAmounts {
  /** Lo pagado, en la moneda del presupuesto (con lo convertido incluido). */
  paid: number
  /** `null` sin presupuesto o con presupuesto 0. Sin redondear a entero. */
  paidPct: number | null
  /** Bs por USD (dólar paralelo de la app) con que se convirtió; `null` = no legible. */
  bobPerUsd: number | null
  /** Pagos que sólo traían la OTRA moneda y se convirtieron. */
  convertedCount: number
  /** Lo que sumaban esos pagos en su moneda original. */
  convertedSource: number
  /** Pagos que sólo traían la otra moneda y NO cuentan: no hay tasa legible. */
  unconvertedCount: number
  unconvertedSource: number
}

/**
 * Un umbral de «Chapería pagada (umbral)» que importa a este vehículo (paso 3b): el de su fase
 * actual, si lo pide, y los de las fases a las que puede pasar. Lo arma `vehicle_bodywork_status`.
 */
export interface BodyworkThreshold {
  stateId: string
  stateName: string
  /** La fase en la que está el vehículo (si no, es una a la que puede pasar). */
  isCurrent: boolean
  isBlocking: boolean
  /** El % que pide la fase; `null` = quien mira no lee los pagos (le llega sólo el bit). */
  thresholdPct: number | null
  /** Lo decide la base, con el mismo hecho que la RPC de cambio de fase. */
  meets: boolean
}

export interface BodyworkShop {
  id: string
  name: string
  /** `null` = el taller no tiene teléfono cargado en Contactos. */
  phone: string | null
}

export interface VehicleBodyworkStatus {
  vehicleId: string
  /** `false` = nadie cargó todavía la chapería (no hay fila). */
  hasRow: boolean
  budgetAmount: number | null
  /** `null` sólo sin fila. */
  budgetCurrency: BodyworkCurrency | null
  shop: BodyworkShop | null
  notes: string | null
  /** Para el control de edición concurrente (`PT409`); `null` sin fila. */
  updatedAt: string | null
  /** «Llegada al chapista», de la tarjeta «Transporte» (paso 1). */
  workshopArrivedAt: string | null
  /** `null` = quien mira no lee los pagos de este vehículo: ve el estado sin cifras. */
  amounts: BodyworkAmounts | null
  /** Los umbrales de la fase actual y de las que siguen (la actual primero); `[]` si ninguna lo pide. */
  thresholds: BodyworkThreshold[]
}

/** Qué dice la tarjeta según el presupuesto. */
export type BodyworkBudgetState =
  'sin-presupuesto' | 'sin-chaperia' | 'presupuesto'

export function bodyworkBudgetState(
  status: Pick<VehicleBodyworkStatus, 'budgetAmount'> | null,
): BodyworkBudgetState {
  if (status?.budgetAmount == null) {
    return 'sin-presupuesto'
  }
  return status.budgetAmount === 0 ? 'sin-chaperia' : 'presupuesto'
}

/** Un monto en la moneda del presupuesto: «$1,200» o «Bs 1.200», como el resto de la app. */
export function fmtBodyworkMoney(
  amount: number | null | undefined,
  currency: BodyworkCurrency,
): string {
  return currency === 'USD' ? fmtUsd(amount) : fmtBob(amount)
}

/** La moneda OTRA que la del presupuesto (la de los pagos que se convierten). */
function otherCurrency(currency: BodyworkCurrency): BodyworkCurrency {
  return currency === 'USD' ? 'BOB' : 'USD'
}

/**
 * «30 %». Hacia abajo a propósito: un 49,99 % no se muestra como 50 % (con un umbral de 50 % el
 * número diría que cumple cuando no). Un pago chiquito no se pierde: 0 < x < 1 es «menos de 1 %».
 */
export function fmtPaidPct(pct: number): string {
  if (pct > 0 && pct < 1) {
    return 'menos de 1 %'
  }
  return `${Math.floor(pct)} %`
}

const RATE = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** «Bs 12,00 por USD (dólar paralelo)». */
export function fmtBobPerUsd(rate: number): string {
  return `Bs ${RATE.format(rate)} por USD (dólar paralelo)`
}

/**
 * Cuando el % incluye pagos de la otra moneda: «Incluye Bs 1.200 convertidos a Bs 12,00 por USD
 * (dólar paralelo).» `null` sin conversiones.
 */
export function bodyworkConversionNotice(
  amounts: BodyworkAmounts,
  budgetCurrency: BodyworkCurrency,
): string | null {
  if (amounts.convertedCount === 0 || amounts.bobPerUsd == null) {
    return null
  }
  const source = fmtBodyworkMoney(
    amounts.convertedSource,
    otherCurrency(budgetCurrency),
  )
  return `Incluye ${source} convertidos a ${fmtBobPerUsd(amounts.bobPerUsd)}.`
}

/**
 * Los pagos que no cuentan porque no hay tipo de cambio para convertirlos: «1 pago de chapería
 * (Bs 1.200) no cuenta: no hay dólar paralelo cargado para convertirlo a USD.» `null` si no hay.
 */
export function bodyworkUnconvertedNotice(
  amounts: BodyworkAmounts,
  budgetCurrency: BodyworkCurrency,
): string | null {
  const n = amounts.unconvertedCount
  if (n === 0) {
    return null
  }
  const source = fmtBodyworkMoney(
    amounts.unconvertedSource,
    otherCurrency(budgetCurrency),
  )
  return n === 1
    ? `1 pago de chapería (${source}) no cuenta: no hay dólar paralelo cargado para convertirlo a ${budgetCurrency}.`
    : `${n} pagos de chapería (${source}) no cuentan: no hay dólar paralelo cargado para convertirlos a ${budgetCurrency}.`
}

/**
 * El umbral que se nombra en la barra y en la carátula: el de la fase actual si lo pide; si no, el
 * de la primera fase a la que puede pasar que lo pida. `null` si ninguna.
 */
export function primaryBodyworkThreshold(
  status: Pick<VehicleBodyworkStatus, 'thresholds'> | null,
): BodyworkThreshold | null {
  const list = status?.thresholds ?? []
  return list.find((t) => t.isCurrent) ?? list[0] ?? null
}

/**
 * La carátula del cajón *Plata*: «Chapería 30 %», o «Chapería 30 % de 50 %» cuando una fase (la
 * actual o una que sigue) pide un mínimo pagado. Sólo con presupuesto (> 0) y a quien lee los pagos;
 * si no, `null` y la carátula queda como era.
 */
export function plataBodyworkHint(
  status: VehicleBodyworkStatus | null,
): string | null {
  if (
    !status ||
    bodyworkBudgetState(status) !== 'presupuesto' ||
    status.amounts?.paidPct == null
  ) {
    return null
  }
  const pct = primaryBodyworkThreshold(status)?.thresholdPct
  return pct != null
    ? `Chapería ${fmtPaidPct(status.amounts.paidPct)} de ${formatThresholdPct(pct)} %`
    : `Chapería ${fmtPaidPct(status.amounts.paidPct)}`
}

/** La etiqueta del requisito, la que la base pone en el mensaje de rechazo. */
export const BODYWORK_THRESHOLD_LABEL = flowFieldLabel(
  'bodywork.threshold_paid',
)

const PLAIN_MONEY = new Intl.NumberFormat('es-BO', {
  maximumFractionDigits: 2,
})

/** «USD 600», «Bs 4.200»: el monto del detalle del umbral, con la moneda escrita. */
export function fmtThresholdMoney(
  amount: number | null | undefined,
  currency: BodyworkCurrency,
): string {
  return `${currency === 'USD' ? 'USD' : 'Bs'} ${PLAIN_MONEY.format(amount ?? 0)}`
}

/**
 * Por qué un vehículo no cumple el umbral de UNA fase, para mostrarlo junto al motivo:
 *  · a quien lee los pagos: «Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)», o «Sin
 *    presupuesto de chapería · esta fase pide 50 %»;
 *  · a los demás: «No cumple el pago mínimo de chapería» (el bit, sin cifras).
 * `null` si lo cumple. Las cifras vienen de la base (`vehicle_bodywork_status`): el «cumple» no se
 * recalcula acá.
 */
export function bodyworkThresholdDetail(
  status: VehicleBodyworkStatus,
  threshold: BodyworkThreshold,
): string | null {
  if (threshold.meets) {
    return null
  }
  // El % de la fase llega sólo a quien lee los pagos: sin él, el bit.
  if (threshold.thresholdPct == null) {
    return 'No cumple el pago mínimo de chapería'
  }
  const asked = `esta fase pide ${formatThresholdPct(threshold.thresholdPct)} %`
  // Sin fila o sin presupuesto no hay montos que mostrar, pero quien lee los pagos sabe por qué.
  if (status.budgetAmount == null) {
    return `Sin presupuesto de chapería · ${asked}`
  }
  const amounts = status.amounts
  const currency = status.budgetCurrency
  if (!amounts || currency == null) {
    return 'No cumple el pago mínimo de chapería'
  }
  return `Pagado ${fmtPaidPct(amounts.paidPct ?? 0)} · ${asked} (${fmtThresholdMoney(amounts.paid, currency)} de ${PLAIN_MONEY.format(status.budgetAmount)})`
}

/** El detalle de cada fase cuyo umbral el vehículo no cumple: stateId → texto. */
export function bodyworkThresholdDetails(
  status: VehicleBodyworkStatus | null,
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const t of status?.thresholds ?? []) {
    const detail = bodyworkThresholdDetail(status as VehicleBodyworkStatus, t)
    if (detail) {
      out[t.stateId] = detail
    }
  }
  return out
}

/** «Chapería pagada (umbral)» → «Chapería pagada (umbral) — Pagado 30 % · esta fase pide 50 % (…)». */
function annotate(text: string, detail: string): string {
  return text.replace(
    BODYWORK_THRESHOLD_LABEL,
    `${BODYWORK_THRESHOLD_LABEL} — ${detail}`,
  )
}

/**
 * Los motivos por fase (el `StateChanger`, el paso guiado) con el detalle del umbral junto a la
 * etiqueta, sólo donde la fase la nombra. Lo demás queda igual.
 */
export function withBodyworkDetail<T extends string | string[]>(
  byState: Record<string, T>,
  details: Record<string, string>,
): Record<string, T> {
  const out: Record<string, T> = { ...byState }
  for (const [stateId, detail] of Object.entries(details)) {
    const value = out[stateId]
    if (value == null) {
      continue
    }
    out[stateId] = (
      Array.isArray(value)
        ? value.map((v) => annotate(v, detail))
        : annotate(value, detail)
    ) as T
  }
  return out
}

/**
 * El renglón de cabecera del panel de pagos: «Chapería: pagado $300 de $1,000». Sin fila o sin
 * presupuesto, lo dice; sin montos (quien mira no lee los pagos), `null`.
 */
export function bodyworkPaidLine(
  status: VehicleBodyworkStatus | null,
): string | null {
  if (!status?.hasRow || status.budgetCurrency == null) {
    return 'Chapería: sin presupuesto cargado'
  }
  const state = bodyworkBudgetState(status)
  if (state === 'sin-presupuesto') {
    return 'Chapería: sin presupuesto cargado'
  }
  if (state === 'sin-chaperia') {
    return 'Chapería: no lleva (presupuesto 0)'
  }
  if (!status.amounts) {
    return null
  }
  return `Chapería: pagado ${fmtBodyworkMoney(status.amounts.paid, status.budgetCurrency)} de ${fmtBodyworkMoney(status.budgetAmount, status.budgetCurrency)}`
}
