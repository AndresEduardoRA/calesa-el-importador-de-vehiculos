import {
  buildQuoteExportData,
  type QuoteBuildParams,
} from '@/features/cotizaciones/usa/lib/build-quote-usa-export-data'
import {
  buildUsaCardContext,
  type UsaCardContext,
} from '@/features/cotizaciones/lib/card-context/usa'
import type { QuoteExportData } from '@/features/share/quote-export'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { QuoteExchangeLabels } from '@/features/configuracion/lib/quote-settings'

/**
 * Arma el `QuoteBuildParams` compartido: lo consume tanto
 * `buildQuoteExportData` (la tarjeta legada) como `buildUsaCardContext` (el
 * contexto del renderer único, etapa 4) — un solo lugar que lee las columnas
 * crudas de `quote`, para que los dos no puedan divergir.
 */
function toQuoteBuildParams(
  quote: QuoteWithLinks,
  exchangeMode?: ExchangeMode,
  advisorName?: string | null,
  exchangeLabels?: QuoteExchangeLabels,
): QuoteBuildParams {
  const snap = quote.constants_snapshot
  const vehicleType =
    typeof snap?.['vehicle_type'] === 'string'
      ? snap['vehicle_type']
      : undefined

  return {
    quoteId: quote.id,
    date: new Date(quote.created_at).toLocaleDateString('es-BO', {
      timeZone: 'America/La_Paz',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    vehicleType,
    kind: quote.kind,
    title: (quote.title ?? quote.vehicle?.name)?.toUpperCase() ?? '‎',
    asesor:
      advisorName ?? quote.creator?.full_name ?? quote.creator?.handle ?? '—',
    auction: quote.auction,
    transfer_percent: quote.transfer_percent,
    crane: quote.crane,
    hybrid_export_cost: quote.hybrid_export_cost,
    transport: quote.transport,
    commission: quote.commission,
    documentation: quote.documentation,
    special_usa_account_enabled: quote.special_usa_account_enabled,
    special_usa_account: quote.special_usa_account ?? 0,
    blue_dollar: quote.blue_dollar,
    official_dollar: quote.official_dollar,
    customs_dollar: quote.customs_dollar,
    computed_fees: quote.computed_fees ?? 0,
    computed_transfer_usa: quote.computed_transfer_usa ?? 0,
    computed_policy: quote.computed_policy ?? 0,
    computed_tax_ga: quote.computed_tax_ga ?? 0,
    computed_tax_ice: quote.computed_tax_ice ?? 0,
    computed_tax_iva: quote.computed_tax_iva ?? 0,
    computed_total_usd_blue: quote.computed_total_usd_blue ?? 0,
    computed_total_bob: quote.computed_total_bob ?? 0,
    computed_total_usd: quote.computed_total_usd ?? 0,
    computed_total_unified: quote.computed_total_unified ?? 0,
    exchangeMode: exchangeMode ?? quote.exchange_mode ?? 'both',
    ...(exchangeLabels ? { exchangeLabels } : {}),
    showBob: quote.show_bob,
    garantiaValue: quote.participation_guarantee ?? 0,
    showParticipationGuarantee: quote.show_participation_guarantee ?? true,
  }
}

/** Convierte un QuoteWithLinks (USA) al formato que necesita QuoteExportCard. */
export function buildExportData(
  quote: QuoteWithLinks,
  exchangeMode?: ExchangeMode,
  advisorName?: string | null,
  exchangeLabels?: QuoteExchangeLabels,
): QuoteExportData {
  return buildQuoteExportData(
    toQuoteBuildParams(quote, exchangeMode, advisorName, exchangeLabels),
  )
}

/** El contexto de presentación (§4) del renderer único, para el mismo `quote`. */
export function buildUsaCardContextFromQuote(
  quote: QuoteWithLinks,
  exchangeMode?: ExchangeMode,
  advisorName?: string | null,
  exchangeLabels?: QuoteExchangeLabels,
): UsaCardContext {
  return buildUsaCardContext(
    toQuoteBuildParams(quote, exchangeMode, advisorName, exchangeLabels),
  )
}
