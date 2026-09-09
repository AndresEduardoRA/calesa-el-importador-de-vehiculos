import { notFound } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getLiveMode } from '@/lib/layout/live'
import { getQuoteForShare } from '@/features/cotizaciones/queries/quote-for-share'
import { getQuoteDisplaySettings } from '@/features/cotizaciones/queries/quotes-list'
import { displayDefaultsFor } from '@/features/configuracion/lib/quote-settings'
import { buildEditorQuote } from '@/features/cotizaciones/lib/build-editor-quote'
import { buildAccordionExportData } from '@/features/cotizaciones/lib/export-data'
import { QuoteShareEditor } from '@/features/cotizaciones/components/quote-share-editor'
import { listTemplates } from '@/features/share/editor/queries/templates'

export const dynamic = 'force-dynamic'

/**
 * Editor de imágenes de una cotización. Linkeable: la página abre la cotización
 * por su id, sin arrastrar nada del `ShareModal`.
 */
export default async function CompartirPage({
  params,
}: {
  params: Promise<{ quoteId: string }>
}) {
  const { quoteId } = await params

  const profile = await requireProfile()
  const [quote, displayDefaults, live, templates] = await Promise.all([
    getQuoteForShare(quoteId),
    getQuoteDisplaySettings(),
    getLiveMode(),
    listTemplates(),
  ])

  if (!quote) {
    notFound()
  }

  // El asesor del compartir es quien está usando el editor, no quien creó la
  // cotización — mismo criterio que las páginas de listado.
  const exportData = buildAccordionExportData(quote, {
    resolvedExchangeMode:
      quote.exchange_mode ??
      displayDefaultsFor(displayDefaults, quote.import_source).exchangeMode,
    advisorName: profile.full_name,
    live,
  })

  return (
    <QuoteShareEditor
      quote={buildEditorQuote(quote)}
      // `QuoteDetail` es estructuralmente un `ShareableQuote`: el redactor de
      // texto consume la misma forma que ya usaba el ShareModal.
      shareQuote={quote}
      advisorName={profile.full_name}
      exportData={exportData}
      importSource={quote.import_source}
      templates={templates}
      currentUserId={profile.id}
    />
  )
}
