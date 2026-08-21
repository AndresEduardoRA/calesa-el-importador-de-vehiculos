'use client'

import { Loader2 } from 'lucide-react'
import { QuoteAttachmentsSection } from '@/features/cotizaciones/components/quote-attachments-section'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'
import type { QuoteInvoiceRow } from '@/features/cotizaciones/queries/quote-invoices.client'

/** Adjuntos de la cotización (factura / otros), con subida y borrado. */
export function AdjuntosTab({
  quoteId,
  attachments,
  loaded,
  canManage,
  onChanged,
  invoiceUrl,
  invoices,
  onOpenInvoices,
}: {
  quoteId: string
  attachments: QuoteAppraisalAttachment[]
  loaded: boolean
  canManage: boolean
  onChanged: () => void
  /** La factura cargada como URL en el wizard, si la hay. */
  invoiceUrl?: string | null | undefined
  /** Comprobantes emitidos, para nombrarlos en la lista. */
  invoices?: QuoteInvoiceRow[] | undefined
  /** Salta a la tab «Comprobantes»; ausente si el drawer no usa param de tab. */
  onOpenInvoices?: (() => void) | undefined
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
      invoiceUrl={invoiceUrl}
      invoices={invoices}
      onOpenInvoices={onOpenInvoices}
    />
  )
}
