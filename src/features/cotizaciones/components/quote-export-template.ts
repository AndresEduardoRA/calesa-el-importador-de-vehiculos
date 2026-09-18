import { createElement } from 'react'
import {
  CardTemplateUnavailable,
  QuoteCard,
} from '@/features/cotizaciones/components/quote-card-template'
import type { QuoteExportData } from '@/features/share/quote-export'

export type QuoteExportTemplate = React.ComponentType<{
  data: QuoteExportData
}>

/**
 * La tarjeta de exportación, para `ShareModal`/`ShareEditor`/
 * `QuoteCardRasterizer` — que siguen sin cambiar, la firma es la misma
 * `{ data: QuoteExportData }` de siempre.
 *
 * Desde la etapa 6 (docs/plantillas-cotizacion.md §10) ya no hay tres
 * tarjetas legadas por origen entre las que elegir: hay una sola, manejada
 * por `data.cardDefinition`/`data.cardContext` (quien arma `QuoteExportData`
 * los llena vía `resolveCardTemplate`/`resolvePublishedCardTemplate`, ver
 * `lib/export-data.ts` y `hooks/use-resolved-card-template.ts`). Por eso ya
 * no hace falta el origen para elegir componente — queda como función, no
 * como constante, para no tocar los call-sites que ya la invocaban.
 *
 * Si `cardDefinition`/`cardContext` no llegaron —todavía no se resolvió, o
 * `resolveCardTemplate` ya degradó y logueó por qué (§9.4)— se ve
 * `CardTemplateUnavailable`: un aviso visible, no una tarjeta en blanco ni un
 * stack crudo. No loguea acá para no spamear en cada render, ya lo hizo
 * `resolveCardTemplate` una sola vez, en el momento real de la falla.
 */
export function resolveExportTemplate(): QuoteExportTemplate {
  return function CardTemplateBridge({ data }: { data: QuoteExportData }) {
    if (data.cardDefinition && data.cardContext) {
      return createElement(QuoteCard, {
        definition: data.cardDefinition,
        context: data.cardContext,
        logoUrl: data.logoUrl,
      })
    }
    return createElement(CardTemplateUnavailable, {})
  }
}
