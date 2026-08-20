'use client'

import { InvoiceTab as SharedInvoiceTab } from '@/features/cotizaciones/components/invoice-tab'
import { PendingAttachmentsSection } from './pending-attachments-section'
import type { PendingAttachment, WizardState, WizardUpdate } from '../../types'

export { isInvoiceComplete } from '@/features/cotizaciones/components/invoice-tab'

/**
 * El tab de invoice de USA: el componente compartido más los adjuntos
 * retenidos, que sólo existen en este wizard (se suben recién al crear la
 * cotización, porque `quote_attachments.quote_id` es FK NOT NULL).
 */
export function InvoiceTab({
  state,
  update,
  live,
  pendingAttachments,
  onAddAttachment,
  onRemoveAttachment,
}: {
  state: WizardState
  update: WizardUpdate
  live: boolean
  /** Archivos retenidos: se suben al crear la cotización, no antes. */
  pendingAttachments: PendingAttachment[]
  onAddAttachment: (file: File, kind: PendingAttachment['kind']) => void
  onRemoveAttachment: (id: string) => void
}) {
  return (
    <SharedInvoiceTab
      state={state}
      update={update}
      live={live}
      attachments={
        <PendingAttachmentsSection
          pending={pendingAttachments}
          onAdd={onAddAttachment}
          onRemove={onRemoveAttachment}
        />
      }
    />
  )
}
