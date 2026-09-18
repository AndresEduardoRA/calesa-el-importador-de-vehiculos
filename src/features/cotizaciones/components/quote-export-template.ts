import { createElement } from 'react'
import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import { ChinaQuoteExportCard } from '@/features/cotizaciones/china/components/quote/client-quote-result-image'
import { OfficeQuoteExportCard } from '@/features/cotizaciones/office/components/quote/client-quote-result-image'
import { QuoteCard } from '@/features/cotizaciones/components/quote-card-template'
import type { QuoteExportData } from '@/features/share/quote-export'
import type { ImportSource } from '@/types/database'

export type QuoteExportTemplate = React.ComponentType<{
  data: QuoteExportData
}>

const LEGACY_TEMPLATES: Record<ImportSource, QuoteExportTemplate> = {
  usa: QuoteExportCard,
  china: ChinaQuoteExportCard,
  office: OfficeQuoteExportCard,
}

/**
 * Elige la tarjeta de exportación según el origen de la cotización.
 *
 * Punto ÚNICO de decisión a propósito. Antes la rama vivía duplicada en cada
 * sitio que abría el compartir, y dos de ellos (el drawer del listado y la lista
 * de vehículos) pasaban `QuoteExportCard` fijo: una cotización China se exportaba
 * con la tarjeta USA — datos de China con la paleta, las columnas y la fila de
 * garantía de USA. Con un solo resolvedor esa divergencia no puede volver.
 *
 * El parámetro sigue siendo `string` y no `ImportSource` porque llega crudo de
 * `quotes.import_source`, que la BD tipa como `text`. Un valor fuera del
 * vocabulario cae en USA, que es el origen por defecto de la columna.
 *
 * Etapa 4 (docs/plantillas-cotizacion.md §10): el componente devuelto sigue
 * teniendo la MISMA firma `{ data: QuoteExportData }` de siempre —
 * `ShareModal`, `ShareEditor` y `QuoteCardRasterizer` no cambian— pero ahora
 * mira `data.cardDefinition`/`data.cardContext` (quien arma `QuoteExportData`
 * los llena vía `resolveCardTemplate`, ver `lib/export-data.ts` y
 * `hooks/use-resolved-card-template.ts`). Si están los dos, renderiza el
 * renderer único (`QuoteCard`); si no —todavía no se resolvió, o
 * `resolveCardTemplate` ya degradó y logueó por qué—, cae al componente
 * legado de este origen. Es el fallback explícito y temporal de la etapa 4,
 * con fecha de vencimiento en la etapa 6 (§10): no loguea acá para no
 * spamear en cada render, ya lo hizo `resolveCardTemplate` una sola vez, en
 * el momento real de la falla.
 */
export function resolveExportTemplate(
  importSource: string,
): QuoteExportTemplate {
  const Legacy =
    LEGACY_TEMPLATES[importSource as ImportSource] ?? QuoteExportCard

  return function CardTemplateBridge({ data }: { data: QuoteExportData }) {
    if (data.cardDefinition && data.cardContext) {
      return createElement(QuoteCard, {
        definition: data.cardDefinition,
        context: data.cardContext,
        logoUrl: data.logoUrl,
      })
    }
    return createElement(Legacy, { data })
  }
}
