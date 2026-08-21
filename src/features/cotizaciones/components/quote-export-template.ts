import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import { ChinaQuoteExportCard } from '@/features/cotizaciones/china/components/quote/client-quote-result-image'
import { OfficeQuoteExportCard } from '@/features/cotizaciones/office/components/quote/client-quote-result-image'
import type { QuoteExportData } from '@/features/share/quote-export'
import type { ImportSource } from '@/types/database'

export type QuoteExportTemplate = React.ComponentType<{
  data: QuoteExportData
}>

const TEMPLATES: Record<ImportSource, QuoteExportTemplate> = {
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
 */
export function resolveExportTemplate(
  importSource: string,
): QuoteExportTemplate {
  return TEMPLATES[importSource as ImportSource] ?? QuoteExportCard
}
