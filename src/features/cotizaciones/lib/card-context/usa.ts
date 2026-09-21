import type { QuoteBuildParams } from '@/features/cotizaciones/usa/lib/build-quote-usa-export-data'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
  usdEquivalentAtRate,
} from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import { formatAdvisorName } from '@/features/cotizaciones/utils'

/**
 * Contexto de presentación de la tarjeta USA (docs/plantillas-cotizacion.md
 * §4.1). A diferencia de `QuoteExportData`/`QuoteBuildParams`, no arma
 * `category`/`precioLabel`/`precioDesc`/`transporteDesc`/`totalNote`: esos
 * cuatro textos derivados de `vehicle_type`/`kind` pasan a ser `lookups` de
 * la plantilla (§3.4), así que el contexto sólo expone las variables crudas
 * (`vehicle_type`, `kind`) de las que dependen.
 */
export interface UsaCardContext {
  date: string
  title: string
  asesor: string
  vehicle_type?: string
  kind: string
  auction: number
  special_usa_account_enabled: boolean
  special_usa_account: number
  fees: number
  transfer_percent: number
  transfer_usa: number
  crane: number
  show_hybrid_export: boolean
  hybrid_export_cost: number
  transport: number
  commission: number
  show_documentation: boolean
  documentation: number
  show_policy: boolean
  nationalization: number
  blue_dollar: number
  official_dollar: number
  total_usd_display: number
  total_bob: number
  show_bob: boolean
  hide_currency: boolean
  exchange_mode: ExchangeMode
  show_participation_guarantee: boolean
  garantia_value: number
}

export function buildUsaCardContext(p: QuoteBuildParams): UsaCardContext {
  const showPolicy = p.vehicleType !== 'usa_chile'
  const showDoc = p.vehicleType === 'auto' || p.vehicleType === 'hybrid'
  const showHybrid = p.vehicleType === 'hybrid'
  const mode = p.exchangeMode ?? 'both'

  return {
    date: p.date,
    title: p.title,
    asesor: formatAdvisorName(p.asesor, 'first-two-initials'),
    ...(p.vehicleType != null ? { vehicle_type: p.vehicleType } : {}),
    kind: p.kind,
    auction: p.auction,
    special_usa_account_enabled: p.special_usa_account_enabled === true,
    special_usa_account: p.special_usa_account ?? 0,
    fees: p.computed_fees,
    transfer_percent: p.transfer_percent,
    transfer_usa: p.computed_transfer_usa,
    crane: p.crane,
    show_hybrid_export: showHybrid,
    hybrid_export_cost: p.hybrid_export_cost,
    transport: p.transport,
    commission: p.commission,
    show_documentation: showDoc,
    documentation: p.documentation,
    show_policy: showPolicy,
    nationalization:
      p.computed_policy +
      p.computed_tax_ga +
      p.computed_tax_ice +
      p.computed_tax_iva,
    blue_dollar: p.blue_dollar,
    official_dollar: p.official_dollar,
    total_usd_display: rateForMode(
      mode,
      {
        official: p.computed_total_usd ?? p.computed_total_usd_blue,
        parallel: p.computed_total_usd_blue,
        customs: usdEquivalentAtRate(p.computed_total_bob, p.customs_dollar),
      },
      p.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS,
    ).rate,
    total_bob: p.computed_total_bob,
    show_bob: p.showBob ?? mode === 'both',
    hide_currency: p.hideCurrency ?? false,
    exchange_mode: mode,
    show_participation_guarantee: p.showParticipationGuarantee !== false,
    garantia_value: p.garantiaValue ?? Math.round(p.auction * 0.15),
  }
}
