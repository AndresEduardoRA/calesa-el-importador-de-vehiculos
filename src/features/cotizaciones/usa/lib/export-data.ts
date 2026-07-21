import { buildChinaExportData } from '@/features/cotizaciones/china/lib/build-quote-china-export-data'
import { buildQuoteExportData } from '@/features/cotizaciones/usa/lib/build-quote-usa-export-data'
import type { QuoteExportData } from '@/features/share/quote-export'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'

/** Convierte un QuoteWithLinks (USA) al formato que necesita QuoteExportCard. */
export function buildExportData(
  quote: QuoteWithLinks,
  exchangeMode?: ExchangeMode,
  advisorName?: string | null,
): QuoteExportData {
  const snap = quote.constants_snapshot
  const vehicleType =
    typeof snap?.['vehicle_type'] === 'string'
      ? snap['vehicle_type']
      : undefined

  return buildQuoteExportData({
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
    showBob: quote.show_bob,
    garantiaValue: quote.participation_guarantee ?? 0,
    showParticipationGuarantee: quote.show_participation_guarantee ?? true,
  })
}

/**
 * Ensambla el `QuoteExportData` de una cotización del listado, eligiendo el
 * builder USA o China según `import_source` y aplicando `hideCurrency` (live).
 */
export function buildAccordionExportData(
  quote: QuoteWithLinks,
  {
    resolvedExchangeMode,
    advisorName,
    live,
  }: {
    resolvedExchangeMode: ExchangeMode
    advisorName?: string | null | undefined
    live: boolean
  },
): QuoteExportData {
  const isChina = quote.import_source === 'china'
  return {
    ...(isChina
      ? buildChinaExportData({
          quoteId: quote.id,
          date: new Date(quote.created_at).toLocaleDateString('es-BO', {
            timeZone: 'America/La_Paz',
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          }),
          title: (quote.title ?? quote.vehicle?.name ?? '‎').toUpperCase(),
          asesor:
            advisorName ??
            quote.creator?.full_name ??
            quote.creator?.handle ??
            '—',
          snapshot: quote.china_snapshot,
          exchangeMode: resolvedExchangeMode,
          showBob: quote.show_bob,
        })
      : buildExportData(quote, resolvedExchangeMode, advisorName)),
    hideCurrency: live,
  }
}
