'use client'

import { Eye, FileCheck, PenLine, Receipt, User, UserCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SelectedLead } from './types'

/** Fila superior: switch preventa/final + botones cliente/invoice/preview/manual. */
export function TitleToolbar({
  live,
  kind,
  onToggleKind,
  selectedLead,
  onOpenClient,
  isFinal,
  invoiceComplete,
  onOpenInvoice,
  onShowPreview,
  onOpenManual,
}: {
  live: boolean
  kind: 'preliminary' | 'final'
  onToggleKind: () => void
  selectedLead: SelectedLead
  onOpenClient: () => void
  isFinal: boolean
  invoiceComplete: boolean
  onOpenInvoice: () => void
  onShowPreview?: (() => void) | undefined
  onOpenManual: () => void
}) {
  return (
    <div className="flex items-center justify-between gap-2 mb-3">
      <div className="flex items-center gap-2">
        {/* <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Título de cotización
            </p> */}
        {/* Switch preventa / final — oculto en live */}
        {!live && (
          <button
            type="button"
            onClick={onToggleKind}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
              kind === 'preliminary'
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-green-200 bg-green-50 text-green-700',
            )}
          >
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                kind === 'preliminary' ? 'bg-blue-500' : 'bg-green-500',
              )}
            />

            <span>{kind === 'preliminary' ? 'Preventa' : 'Final'}</span>
          </button>
        )}
      </div>

      {/* Toolbar: cliente + switch + invoice */}
      <div className="flex flex-wrap justify-end items-center gap-2">
        {/* Client button — oculto en live */}
        {!live && (
          <button
            type="button"
            onClick={onOpenClient}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
              selectedLead
                ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400'
                : 'border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-700 dark:bg-orange-900/20 dark:text-orange-400',
            )}
          >
            {selectedLead ? <UserCheck size={14} /> : <User size={14} />}
            <span className="max-w-35 truncate">
              {selectedLead ? selectedLead.name : 'Sin cliente'}
            </span>
            {!selectedLead && (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
            )}
          </button>
        )}

        {/* Invoice button — solo cuando kind === "final" */}
        {isFinal && (
          <button
            type="button"
            onClick={onOpenInvoice}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
              invoiceComplete
                ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400'
                : 'border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-700 dark:bg-orange-900/20 dark:text-orange-400',
            )}
          >
            {invoiceComplete ? <FileCheck size={14} /> : <Receipt size={14} />}
            <span>Invoice</span>
            {!invoiceComplete && (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
            )}
          </button>
        )}

        {/* Preview button */}
        {onShowPreview && (
          <button
            type="button"
            onClick={onShowPreview}
            className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
            title="Vista previa de cotización"
          >
            <Eye size={14} />
            <span>Preview</span>
          </button>
        )}

        {/* Crear vehículo manualmente — siempre visible */}
        <button
          type="button"
          onClick={onOpenManual}
          className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
          title="Crear vehículo manualmente"
        >
          <PenLine size={14} />
          <span>Crear vehículo manualmente</span>
        </button>
      </div>
    </div>
  )
}
