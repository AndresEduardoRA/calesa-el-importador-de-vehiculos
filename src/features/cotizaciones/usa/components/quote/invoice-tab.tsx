'use client'

import { cn } from '@/lib/utils'
import { PendingAttachmentsSection } from './pending-attachments-section'
import type { PendingAttachment, WizardState, WizardUpdate } from '../../types'

/** Regla de completitud del invoice (preliminar no requiere invoice). */
export function isInvoiceComplete(state: WizardState): boolean {
  if (state.kind !== 'final') {
    return true
  }
  return Boolean(
    state.invoice_number &&
    state.invoice_date &&
    state.invoice_amount_usd &&
    state.invoice_url,
  )
}

/**
 * Tab de datos de invoice (solo USA). Incluye el switch preliminar/final en su
 * cabecera; el invoice solo aplica cuando la cotización es final.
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
  const isFinal = state.kind === 'final'

  return (
    <div className="space-y-4">
      {!live && (
        <button
          type="button"
          onClick={() => update({ kind: isFinal ? 'preliminary' : 'final' })}
          className={cn(
            'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
            isFinal
              ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400'
              : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-400',
          )}
        >
          <span
            className={cn(
              'h-2 w-2 rounded-full',
              isFinal ? 'bg-green-500' : 'bg-blue-500',
            )}
          />
          {isFinal ? 'Cotización final' : 'Cotización preventa'}
        </button>
      )}

      {isFinal ? (
        <div className="space-y-3">
          <div>
            <label className="label">N° Invoice</label>
            <input
              className="input"
              placeholder="INV-12345"
              value={state.invoice_number}
              onChange={(e) => update({ invoice_number: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Fecha invoice</label>
            <input
              className="input"
              type="date"
              value={state.invoice_date}
              onChange={(e) => update({ invoice_date: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Monto invoice (USD)</label>
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={state.invoice_amount_usd ?? ''}
              onChange={(e) =>
                update({
                  invoice_amount_usd: e.target.value
                    ? Number(e.target.value)
                    : null,
                })
              }
            />
          </div>
          <div>
            <label className="label">URL invoice</label>
            <input
              className="input"
              type="url"
              placeholder="https://…"
              value={state.invoice_url}
              onChange={(e) => update({ invoice_url: e.target.value })}
            />
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              ¿Tienes el archivo? Adjúntalo abajo.
            </p>
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-6 text-center text-sm text-(--color-ink-soft)">
          El invoice solo aplica a cotizaciones finales.
        </p>
      )}

      {/* Fuera de la rama `final`: el tipo "Otro" aplica también a preventa. */}
      <PendingAttachmentsSection
        pending={pendingAttachments}
        onAdd={onAddAttachment}
        onRemove={onRemoveAttachment}
      />
    </div>
  )
}
