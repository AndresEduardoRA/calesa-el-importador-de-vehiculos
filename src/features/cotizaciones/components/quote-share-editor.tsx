'use client'

import { ShareEditor } from '@/features/share/editor/components/share-editor'
import { resolveExportTemplate } from './quote-export-template'
import type { QuoteExportData } from '@/features/share/quote-export'
import type { EditorQuote } from '@/features/share/editor/types'

/**
 * Puente `cotizaciones` → `share` para el editor.
 *
 * Existe por dos motivos que no son de estilo:
 *
 * 1. Dirección de dependencia: las tarjetas viven en `cotizaciones` y el editor
 *    en `share`; `share` no debe importar de `cotizaciones`. Igual que
 *    `ShareModal`, el editor recibe la tarjeta inyectada por props.
 * 2. Frontera servidor/cliente: las tarjetas no llevan `'use client'`, así que
 *    la página (Server Component) no puede pasárselas como prop al editor. Este
 *    componente cliente las importa y las resuelve del lado bueno de la frontera.
 */
export function QuoteShareEditor({
  quote,
  exportData,
  importSource,
}: {
  quote: EditorQuote
  exportData: QuoteExportData
  importSource: string
}) {
  return (
    <ShareEditor
      quote={quote}
      exportData={exportData}
      exportTemplate={resolveExportTemplate(importSource)}
    />
  )
}
