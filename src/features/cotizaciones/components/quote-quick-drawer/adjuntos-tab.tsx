'use client'

import { Loader2 } from 'lucide-react'
import { QuoteAttachmentsSection } from '@/features/cotizaciones/components/quote-attachments-section'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'

/** Adjuntos de la cotización (factura / otros), con subida y borrado. */
export function AdjuntosTab({
  quoteId,
  attachments,
  loaded,
  canManage,
  onChanged,
}: {
  quoteId: string
  attachments: QuoteAppraisalAttachment[]
  loaded: boolean
  canManage: boolean
  onChanged: () => void
}) {
  if (!loaded) {
    return (
      <Loader2 size={16} className="animate-spin text-(--color-ink-faint)" />
    )
  }
  return (
    <QuoteAttachmentsSection
      quoteId={quoteId}
      attachments={attachments}
      canManage={canManage}
      onChanged={onChanged}
    />
  )
}
