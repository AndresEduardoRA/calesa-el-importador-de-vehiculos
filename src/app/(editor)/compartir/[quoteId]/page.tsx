import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { getLiveMode } from '@/lib/layout/live'
import { getQuoteForShare } from '@/features/cotizaciones/queries/quote-for-share'
import { getQuoteDisplaySettings } from '@/features/cotizaciones/queries/quotes-list'
import { resolveCardTemplate } from '@/features/cotizaciones/queries/card-template-versions'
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
  const [quote, presentationSettings, live, templates] = await Promise.all([
    getQuoteForShare(quoteId),
    getQuoteDisplaySettings(),
    getLiveMode(),
    listTemplates(),
  ])

  // Compra directa USA todavía no se comparte: su tarjeta y su editor son la
  // Parte B (docs/PLAN.md), y armar el editor con los builders de USA pintaría
  // una tarjeta de subasta con sus números. Los botones que llegan acá ya están
  // deshabilitados; esto cubre la URL escrita a mano.
  if (!quote || quote.import_source === 'dealer') {
    notFound()
  }

  // La definición de plantilla de ESTA cotización, resuelta server-side — la
  // única pieza async de `buildAccordionExportData`. Si falla o no valida,
  // `resolveCardTemplate` ya logueó por qué y devuelve `null`; el editor
  // muestra `CardTemplateUnavailable` (docs/plantillas-cotizacion.md §9.4).
  const supabase = await createClient()
  const cardDefinition = await resolveCardTemplate(supabase, quote)

  // El asesor del compartir es quien está usando el editor, no quien creó la
  // cotización — mismo criterio que las páginas de listado.
  const exportData = buildAccordionExportData(quote, {
    resolvedExchangeMode:
      quote.exchange_mode ??
      displayDefaultsFor(presentationSettings.defaults, quote.import_source)
        .exchangeMode,
    advisorName: profile.full_name,
    live,
    cardDefinition,
    exchangeLabels: presentationSettings.labels,
  })

  return (
    <QuoteShareEditor
      quote={buildEditorQuote(quote, {
        seesTrash: profile.role === 'admin' || profile.role === 'owner',
      })}
      // `QuoteDetail` es estructuralmente un `ShareableQuote`: el redactor de
      // texto consume la misma forma que ya usaba el ShareModal.
      shareQuote={quote}
      advisorName={profile.full_name}
      exportData={exportData}
      templates={templates}
      currentUserId={profile.id}
    />
  )
}
