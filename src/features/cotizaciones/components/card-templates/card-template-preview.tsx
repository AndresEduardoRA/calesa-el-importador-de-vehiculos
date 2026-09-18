'use client'

import { AlertTriangle } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { useLogoDataUrl } from '@/features/share/editor/hooks/use-logo-data-url'
import { QuoteCard } from '@/features/cotizaciones/components/quote-card-template'
import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'

/**
 * Vista previa en vivo: el `QuoteCard` real, con la definición que se está
 * editando, renderizado contra una cotización de referencia real del origen
 * (docs/plantillas-cotizacion.md §11, guardarraíl 2). Sin cotización de
 * referencia, dice qué falta — no revienta (caso no feliz del enunciado).
 */
export function CardTemplatePreview({
  definition,
  context,
}: {
  definition: QuoteCardDefinition
  context: CardContext | null
}) {
  const logo = useLogoDataUrl()

  if (!context) {
    return (
      <EmptyState
        icon={<AlertTriangle size={24} />}
        title="Sin cotización de referencia"
        description="Todavía no hay ninguna cotización de este origen para armar la vista previa. Publicá igual si estás seguro de la definición: la próxima cotización de este origen ya va a usarla."
      />
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
      <QuoteCard
        definition={definition}
        context={context}
        logoUrl={logo.dataUrl}
      />
    </div>
  )
}
