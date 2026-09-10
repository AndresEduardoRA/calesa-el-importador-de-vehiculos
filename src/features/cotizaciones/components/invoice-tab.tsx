'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly, serializeDateOnly } from '@/lib/dates'
import type { QuoteKind } from '@/types/database'

/**
 * Los campos de invoice de una cotización, sin atarse al estado de ningún
 * wizard: USA y China son dos componentes distintos con dos estados distintos,
 * y el invoice es el mismo dato en los dos.
 */
export interface InvoiceFields {
  kind: QuoteKind
  invoice_number: string
  invoice_url: string
  invoice_amount_usd: number | null
  invoice_date: string
}

/** Regla de completitud del invoice (una preventa no requiere invoice). */
export function isInvoiceComplete(state: InvoiceFields): boolean {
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
 * Datos del invoice **del proveedor** (la factura que llega con la importación),
 * más el switch preventa/final en la cabecera.
 *
 * Ojo con el nombre: esto NO es la factura que el negocio le emite al cliente
 * —esa es `quote_invoices`—, sino los datos de una factura ajena, tipeados a
 * mano para dejar registrado el costo.
 */
export function InvoiceTab({
  state,
  update,
  live,
  attachments,
}: {
  state: InvoiceFields
  update: (u: Partial<InvoiceFields>) => void
  live: boolean
  /** Sección de adjuntos, si el wizard la tiene (USA la usa, China no). */
  attachments?: ReactNode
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
            <DateTimePicker
              mode="date"
              value={parseDateOnly(state.invoice_date)}
              onChange={(d) =>
                update({ invoice_date: d ? serializeDateOnly(d) : '' })
              }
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
            {attachments ? (
              <p className="mt-1 text-xs text-(--color-ink-faint)">
                ¿Tienes el archivo? Adjúntalo abajo.
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-6 text-center text-sm text-(--color-ink-soft)">
          El invoice solo aplica a cotizaciones finales.
        </p>
      )}

      {/* Fuera de la rama `final`: el tipo "Otro" aplica también a preventa. */}
      {attachments}
    </div>
  )
}
