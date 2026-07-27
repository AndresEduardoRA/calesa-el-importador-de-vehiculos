import { notFound } from 'next/navigation'
import { getQuoteForShare } from '@/features/cotizaciones/queries/quote-for-share'
import { buildEditorQuote } from '@/features/cotizaciones/lib/build-editor-quote'
import { ShareEditor } from '@/features/share/editor/components/share-editor'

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

  const quote = await getQuoteForShare(quoteId)
  if (!quote) {
    notFound()
  }

  return <ShareEditor quote={buildEditorQuote(quote)} />
}
