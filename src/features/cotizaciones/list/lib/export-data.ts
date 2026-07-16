import { buildExportData } from '@/features/cotizaciones/list/components/quote-list-item'
import { buildChinaExportData } from '@/features/cotizaciones/china/lib/quote'
import type { QuoteExportData } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'

type ExchangeMode = 'official' | 'blue' | 'both'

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
