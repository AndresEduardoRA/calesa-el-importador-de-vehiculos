import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
  usdEquivalentAtRate,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import { chinaNominalTotalUsd } from '@/features/cotizaciones/china/lib/build-quote-china'
import { snapNum } from '@/features/cotizaciones/list/components/quote-item/utils'
import { formatAdvisorName } from '@/features/cotizaciones/utils'

/**
 * Contexto de presentación de la tarjeta CHINA (docs/plantillas-cotizacion.md
 * §4.1). Los campos derivados de `china_snapshot` (todo excepto
 * date/title/asesor/total_usd/total_bob/total_usd_display/show_bob/
 * hide_currency/exchange_mode) son OPCIONALES a propósito — no son
 * `Omit<ChinaSnapshot, 'constants_used'>` textual como sugería la primera
 * redacción del documento (corregido en §4.1): una cotización anterior a
 * `20260917150000_quote_china_deconsolidation_land_transport.sql` no tiene
 * `deconsolidation` ni `land_transport` en su snapshot, y el contrato (§4.3)
 * exige distinguir "ausente" de "vale 0" — lo que un campo `number` requerido
 * no puede expresar. `total_usd`/`total_bob`/`total_usd_display` SÍ quedan
 * obligatorios: la tarjeta siempre los muestra (vía `snapNum`, que folds
 * ausente→0), así que si folden acá también nunca se ve una fila «—» que hoy
 * no exista — ver `card-template-fixtures.ts`, caso `china_snapshot = null`.
 */
export interface ChinaCardContext {
  date: string
  title: string
  asesor: string
  purchase_china?: number
  export_docs?: number
  transfer?: number
  crane?: number
  transport?: number
  deconsolidation?: number
  land_transport?: number
  logistics_commission?: number
  entry_docs?: number
  policy_usd?: number
  tc_paralelo?: number
  tc_oficial?: number
  total_usd: number
  total_bob: number
  total_usd_display: number
  show_bob: boolean
  hide_currency: boolean
  exchange_mode: ExchangeMode
}

const SNAPSHOT_NUMBER_KEYS = [
  'purchase_china',
  'export_docs',
  'transfer',
  'crane',
  'transport',
  'deconsolidation',
  'land_transport',
  'logistics_commission',
  'entry_docs',
  'policy_usd',
  'tc_paralelo',
  'tc_oficial',
] as const

type SnapshotNumberField = Partial<
  Record<(typeof SNAPSHOT_NUMBER_KEYS)[number], number>
>

/** Sólo incluye la clave si el snapshot la trae como número — nunca foldea
 *  una clave ausente a 0 (§4.3). */
function snapshotNumberFields(
  snapshot: Record<string, unknown> | null,
): SnapshotNumberField {
  const out: SnapshotNumberField = {}
  for (const key of SNAPSHOT_NUMBER_KEYS) {
    const v = snapshot?.[key]
    if (typeof v === 'number') {
      out[key] = v
    }
  }
  return out
}

export function buildChinaCardContext(params: {
  date: string
  title: string
  asesor: string
  snapshot: Record<string, unknown> | null
  customsDollar: number
  exchangeMode?: ExchangeMode
  exchangeLabels?: QuoteExchangeLabels
  showBob?: boolean
  hideCurrency?: boolean
}): ChinaCardContext {
  const s = params.snapshot
  const mode = params.exchangeMode ?? 'both'

  return {
    date: params.date,
    title: params.title,
    asesor: formatAdvisorName(params.asesor, 'first-two-initials'),
    ...snapshotNumberFields(s),
    total_usd: snapNum(s, 'total_usd'),
    total_bob: snapNum(s, 'total_bob'),
    total_usd_display: rateForMode(
      mode,
      {
        official: chinaNominalTotalUsd(s),
        parallel: snapNum(s, 'total_usd'),
        customs: usdEquivalentAtRate(
          snapNum(s, 'total_bob'),
          params.customsDollar,
        ),
      },
      params.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS,
    ).rate,
    show_bob: params.showBob ?? true,
    hide_currency: params.hideCurrency ?? false,
    exchange_mode: mode,
  }
}
