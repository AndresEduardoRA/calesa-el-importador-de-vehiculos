'use client'

import { ShareEditor } from '@/features/share/editor/components/share-editor'
import { resolveExportTemplate } from './quote-export-template'
import type { QuoteExportData } from '@/features/share/quote-export'
import type { ShareableQuote } from '@/features/share/quote-share'
import type { EditorQuote, ShareTemplate } from '@/features/share/editor/types'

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
  shareQuote,
  advisorName,
  exportData,
  importSource,
  templates,
  currentUserId,
}: {
  quote: EditorQuote
  shareQuote: ShareableQuote
  advisorName: string | null
  exportData: QuoteExportData
  importSource: string
  templates: ShareTemplate[]
  currentUserId: string
}) {
  return (
    <ShareEditor
      quote={quote}
      shareQuote={shareQuote}
      advisorName={advisorName}
      exportData={exportData}
      exportTemplate={resolveExportTemplate(importSource)}
      templates={templates}
      currentUserId={currentUserId}
    />
  )
}
