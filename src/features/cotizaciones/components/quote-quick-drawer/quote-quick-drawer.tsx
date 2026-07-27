'use client'

import { Drawer } from '@/components/ui/drawer'
import type { QuoteDetail } from '@/features/cotizaciones/types'
import {
  QuoteQuickDrawerBody,
  type QuoteQuickDrawerBodyProps,
} from './quote-quick-drawer-body'

/**
 * Drawer lateral con el detalle de la cotización: Resumen · Desglose ·
 * Historial · Comentarios · Adjuntos · Moderación.
 */
export function QuoteQuickDrawer({
  quote,
  onClose,
  ...bodyProps
}: Omit<QuoteQuickDrawerBodyProps, 'quote' | 'onDeleted' | 'onNavigate'> & {
  quote: QuoteDetail | null
  onClose: () => void
}) {
  return (
    <Drawer
      open={quote !== null}
      onClose={onClose}
      title={quote?.title ?? quote?.vehicle?.name ?? 'Cotización'}
      side="right"
      size="lg"
    >
      {quote && (
        <QuoteQuickDrawerBody
          key={quote.id}
          quote={quote}
          onDeleted={onClose}
          onNavigate={onClose}
          {...bodyProps}
        />
      )}
    </Drawer>
  )
}
