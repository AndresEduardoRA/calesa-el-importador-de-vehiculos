import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { QUOTE_LINKS_SELECT } from '@/features/cotizaciones/queries/quote-select'
import { buildAccordionExportData } from '@/features/cotizaciones/lib/export-data'
import type { CardContext } from '@/features/share/quote-card-definition'
import type { CardTemplateSource } from '@/features/cotizaciones/lib/card-templates/card-template-source'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'

/**
 * La cotización REAL más reciente de un origen, para la vista previa en vivo
 * del editor de plantillas (docs/plantillas-cotizacion.md §11, guardarraíl
 * 2: "publicar exige haber visto el resultado"). Una sola fila —no hace
 * falta paginar ni acotar por ids, es un `.limit(1)`—, así que la regla del
 * `.in()` acotado a una página no aplica acá.
 *
 * `null` si el origen todavía no tiene ninguna cotización: la vista previa lo
 * dice ("no hay cotización de referencia para este origen") en vez de romper.
 */
export async function getPreviewQuote(
  source: CardTemplateSource,
): Promise<QuoteWithLinks | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quotes')
    .select(QUOTE_LINKS_SELECT)
    .eq('import_source', source)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    console.error('getPreviewQuote:', error.message)
    return null
  }
  return (data as unknown as QuoteWithLinks | null) ?? null
}

/** El `CardContext` de una cotización de referencia, listo para `QuoteCard`. */
export function previewContextOf(quote: QuoteWithLinks): CardContext {
  return (
    buildAccordionExportData(quote, {
      resolvedExchangeMode: quote.exchange_mode ?? 'both',
      live: false,
    }).cardContext ?? {}
  )
}
