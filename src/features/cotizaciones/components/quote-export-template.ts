import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import { ChinaQuoteExportCard } from '@/features/cotizaciones/china/components/quote/client-quote-result-image'
import type { QuoteExportData } from '@/features/share/quote-export'

export type QuoteExportTemplate = React.ComponentType<{
  data: QuoteExportData
}>

/**
 * Elige la tarjeta de exportación según el origen de la cotización.
 *
 * Punto ÚNICO de decisión a propósito. Antes la rama vivía duplicada en cada
 * sitio que abría el compartir, y dos de ellos (el drawer del listado y la lista
 * de vehículos) pasaban `QuoteExportCard` fijo: una cotización China se exportaba
 * con la tarjeta USA — datos de China con la paleta, las columnas y la fila de
 * garantía de USA. Con un solo resolvedor esa divergencia no puede volver.
 */
export function resolveExportTemplate(
  importSource: string,
): QuoteExportTemplate {
  return importSource === 'china' ? ChinaQuoteExportCard : QuoteExportCard
}
