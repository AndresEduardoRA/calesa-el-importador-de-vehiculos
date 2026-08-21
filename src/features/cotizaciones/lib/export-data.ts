import { buildChinaExportData } from '@/features/cotizaciones/china/lib/build-quote-china-export-data'
import { buildOfficeExportData } from '@/features/cotizaciones/office/lib/build-quote-office-export-data'
import { buildExportData } from '@/features/cotizaciones/usa/lib/export-data'
import type { QuoteExportData } from '@/features/share/quote-export'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'

/**
 * Elige el BUILDER de datos de exportación según `import_source`.
 *
 * Es el hermano de `resolveExportTemplate`, que elige la TARJETA: uno decide
 * con qué se pinta y el otro qué se pinta, y los dos tienen que estar de
 * acuerdo. Vivió en `usa/lib/` mientras hubo dos orígenes —ya siendo
 * China-aware— y se mudó acá al aparecer el tercero: un despachador por origen
 * no es del subdominio USA. El adaptador puramente USA (`buildExportData`) sí
 * se queda en `usa/lib/export-data.ts`.
 */
function fmtQuoteDate(createdAt: string): string {
  return new Date(createdAt).toLocaleDateString('es-BO', {
    timeZone: 'America/La_Paz',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

function advisorOf(
  quote: QuoteWithLinks,
  advisorName?: string | null | undefined,
): string {
  return advisorName ?? quote.creator?.full_name ?? quote.creator?.handle ?? '—'
}

/**
 * Ensambla el `QuoteExportData` de una cotización del listado, eligiendo el
 * builder USA, China u Oficina según `import_source` y aplicando `hideCurrency`
 * (live).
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
  const title = (quote.title ?? quote.vehicle?.name ?? '‎').toUpperCase()

  if (quote.import_source === 'china') {
    return {
      ...buildChinaExportData({
        quoteId: quote.id,
        date: fmtQuoteDate(quote.created_at),
        title,
        asesor: advisorOf(quote, advisorName),
        snapshot: quote.china_snapshot,
        exchangeMode: resolvedExchangeMode,
        showBob: quote.show_bob,
      }),
      hideCurrency: live,
    }
  }

  // Oficina lee columnas planas: no tiene snapshot (ver `build-quote-office.ts`).
  if (quote.import_source === 'office') {
    return {
      ...buildOfficeExportData({
        quoteId: quote.id,
        date: fmtQuoteDate(quote.created_at),
        title,
        asesor: advisorOf(quote, advisorName),
        agreedPriceUsd: quote.fob_or_msrp,
        discountUsd: quote.discount_usd ?? 0,
        blueDollar: quote.blue_dollar,
        totalUsd: quote.computed_total_usd ?? 0,
        totalBob: quote.computed_total_bob ?? 0,
        exchangeMode: resolvedExchangeMode,
        showBob: quote.show_bob,
      }),
      hideCurrency: live,
    }
  }

  return {
    ...buildExportData(quote, resolvedExchangeMode, advisorName),
    hideCurrency: live,
  }
}
