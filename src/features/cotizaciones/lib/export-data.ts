import { buildChinaExportData } from '@/features/cotizaciones/china/lib/build-quote-china-export-data'
import { buildOfficeExportData } from '@/features/cotizaciones/office/lib/build-quote-office-export-data'
import {
  buildExportData,
  buildUsaCardContextFromQuote,
} from '@/features/cotizaciones/usa/lib/export-data'
import { buildChinaCardContext } from '@/features/cotizaciones/lib/card-context/china'
import { buildOfficeCardContext } from '@/features/cotizaciones/lib/card-context/office'
import type { QuoteExportData } from '@/features/share/quote-export'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'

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
 *
 * Además arma el `cardContext` (docs/plantillas-cotizacion.md §4) del mismo
 * `quote` — pura computación, sin I/O — y lo adjunta junto con
 * `cardDefinition`, que el llamante ya tiene que haber resuelto por su cuenta
 * (`resolveCardTemplate`/`useResolvedCardTemplate`, la única pieza async). Un
 * llamante que no pasa `cardDefinition` obtiene el mismo `QuoteExportData` de
 * siempre más un `cardContext` que nadie mira — `resolveExportTemplate` sólo
 * renderiza `QuoteCard` cuando las dos cosas están presentes; si no, muestra
 * `CardTemplateUnavailable` (§9.4).
 */
export function buildAccordionExportData(
  quote: QuoteWithLinks,
  {
    resolvedExchangeMode,
    advisorName,
    live,
    cardDefinition,
    exchangeLabels = FALLBACK_QUOTE_EXCHANGE_LABELS,
  }: {
    resolvedExchangeMode: ExchangeMode
    advisorName?: string | null | undefined
    live: boolean
    cardDefinition?: QuoteCardDefinition | null | undefined
    /** Copy de `app_settings` vigente al reexportar, no histórico de la fila. */
    exchangeLabels?: QuoteExchangeLabels | undefined
  },
): QuoteExportData {
  const title = (quote.title ?? quote.vehicle?.name ?? '‎').toUpperCase()

  // Compra directa USA todavía no tiene tarjeta ni export (Parte B,
  // docs/PLAN.md): datos mínimos y SIN plantilla, así `resolveExportTemplate`
  // muestra «tarjeta no disponible» en vez de caer en el armador de USA y
  // pintar una tarjeta de subasta con los números de un dealer.
  if (quote.import_source === 'dealer') {
    return {
      quoteId: quote.id,
      date: fmtQuoteDate(quote.created_at),
      category: 'COMPRA DIRECTA USA',
      title,
      asesor: advisorOf(quote, advisorName),
      groups: [],
      totalUsd: quote.computed_total_usd_blue ?? 0,
      totalUsdOfficial: quote.computed_total_usd ?? 0,
      totalBob: quote.computed_total_bob ?? 0,
      exchangeMode: resolvedExchangeMode,
      showBob: quote.show_bob,
      totalNote: '',
      disclaimer: '',
      garantiaLabel: '',
      garantiaValue: 0,
      showParticipationGuarantee: false,
      hideCurrency: live,
      cardDefinition: null,
    }
  }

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
        exchangeLabels,
      }),
      hideCurrency: live,
      cardDefinition,
      cardContext: {
        ...buildChinaCardContext({
          date: fmtQuoteDate(quote.created_at),
          title,
          asesor: advisorOf(quote, advisorName),
          snapshot: quote.china_snapshot,
          exchangeMode: resolvedExchangeMode,
          showBob: quote.show_bob,
          hideCurrency: live,
          exchangeLabels,
        }),
        exchange_label_official: exchangeLabels.official,
        exchange_label_blue: exchangeLabels.blue,
        exchange_label_unified: exchangeLabels.unified,
      },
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
        officialDollar: quote.official_dollar,
        totalUsd: quote.computed_total_usd ?? 0,
        exchangeMode: resolvedExchangeMode,
        showBob: quote.show_bob,
        exchangeLabels,
      }),
      hideCurrency: live,
      cardDefinition,
      cardContext: {
        ...buildOfficeCardContext({
          date: fmtQuoteDate(quote.created_at),
          title,
          asesor: advisorOf(quote, advisorName),
          agreedPriceUsd: quote.fob_or_msrp,
          discountUsd: quote.discount_usd ?? 0,
          blueDollar: quote.blue_dollar,
          officialDollar: quote.official_dollar,
          totalUsd: quote.computed_total_usd ?? 0,
          exchangeMode: resolvedExchangeMode,
          showBob: quote.show_bob,
          hideCurrency: live,
        }),
        exchange_label_official: exchangeLabels.official,
        exchange_label_blue: exchangeLabels.blue,
        exchange_label_unified: exchangeLabels.unified,
      },
    }
  }

  return {
    ...buildExportData(
      quote,
      resolvedExchangeMode,
      advisorName,
      exchangeLabels,
    ),
    hideCurrency: live,
    cardDefinition,
    cardContext: {
      ...buildUsaCardContextFromQuote(
        quote,
        resolvedExchangeMode,
        advisorName,
        exchangeLabels,
      ),
      hide_currency: live,
      exchange_label_official: exchangeLabels.official,
      exchange_label_blue: exchangeLabels.blue,
      exchange_label_unified: exchangeLabels.unified,
    },
  }
}
