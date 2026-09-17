'use client'

import {
  ChevronRight,
  Loader2,
  Paperclip,
  ReceiptText,
  Trash2,
  Upload,
} from 'lucide-react'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'
import { useQuoteAttachments } from '@/features/cotizaciones/hooks/use-quote-attachments'
import type { QuoteInvoiceRow } from '@/features/cotizaciones/queries/quote-invoices.client'

const KIND_LABEL: Record<string, string> = { invoice: 'Factura', other: 'Otro' }

export function QuoteAttachmentsSection({
  quoteId,
  attachments,
  canManage,
  onChanged,
  invoiceUrl,
  invoices,
  onOpenInvoices,
}: {
  quoteId: string
  attachments: QuoteAppraisalAttachment[]
  canManage: boolean
  /** Recarga la lista cuando quien la provee no depende de `router.refresh()`. */
  onChanged?: (() => void) | undefined
  /**
   * `quotes.invoice_url` — la otra vía de adjuntar una factura (una URL tipeada
   * en el wizard). Se lista junto a los archivos para ver "la factura" en un
   * solo lugar; no se borra desde aquí porque no vive en `quote_attachments`.
   */
  invoiceUrl?: string | null | undefined
  /**
   * Comprobantes de venta EMITIDOS por el negocio. No son archivos: el PDF se
   * genera al descargarlo, así que acá sólo se nombran y se manda al usuario a
   * su propia tab, donde vive la vista previa y la anulación.
   */
  invoices?: QuoteInvoiceRow[] | undefined
  onOpenInvoices?: (() => void) | undefined
}) {
  const {
    fileRef,
    kind,
    setKind,
    uploading,
    deletingId,
    handleUpload,
    handleDelete,
    dialog,
  } = useQuoteAttachments(quoteId, onChanged)

  return (
    <div className="card p-5">
      {dialog}
      <h3 className="mb-3 font-semibold">Adjuntos</h3>

      {(invoices?.length ?? 0) > 0 && onOpenInvoices && (
        <ul className="mb-3 space-y-1.5 border-b border-(--color-line) pb-3 text-sm">
          {invoices?.map((inv) => (
            <li key={inv.id}>
              <button
                type="button"
                onClick={onOpenInvoices}
                className="flex w-full items-center gap-1.5 text-left text-(--color-copper) hover:underline"
              >
                <ReceiptText size={12} className="shrink-0" />
                <span
                  className={`truncate ${inv.voided_at ? 'line-through opacity-70' : ''}`}
                >
                  Comprobante {inv.series}-{inv.number}
                </span>
                <ChevronRight size={12} className="ml-auto shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {attachments.length === 0 && !invoiceUrl ? (
        <p className="text-sm text-(--color-ink-faint)">Sin adjuntos.</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {invoiceUrl && (
            <li className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <Paperclip
                  size={12}
                  className="shrink-0 text-(--color-ink-faint)"
                />
                <a
                  href={invoiceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="truncate text-(--color-copper) hover:underline"
                >
                  {invoiceUrl}
                </a>
                <span className="shrink-0 text-xs text-(--color-ink-faint)">
                  (Factura · URL)
                </span>
              </span>
            </li>
          )}

          {attachments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <Paperclip
                  size={12}
                  className="shrink-0 text-(--color-ink-faint)"
                />
                {a.signedUrl ? (
                  <a
                    href={a.signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate text-(--color-copper) hover:underline"
                  >
                    {a.filename}
                  </a>
                ) : (
                  <span className="truncate">{a.filename}</span>
                )}
                <span className="shrink-0 text-xs text-(--color-ink-faint)">
                  ({KIND_LABEL[a.kind] ?? a.kind})
                </span>
              </span>
              {canManage && (
                <button
                  type="button"
                  onClick={() => handleDelete(a.id, a.storagePath)}
                  disabled={deletingId === a.id}
                  className="btn btn-icon btn-icon-danger shrink-0"
                  title="Eliminar"
                >
                  {deletingId === a.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Trash2 size={13} />
                  )}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 border-t border-(--color-line) pt-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {/* Tipo de documento */}
          <label className="flex items-center gap-2">
            <span className="text-xs font-medium text-(--color-ink-soft)">
              Documento
            </span>

            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as 'invoice' | 'other')}
              className="select h-9 w-auto text-sm"
              disabled={uploading}
            >
              <option value="invoice">Factura</option>
              <option value="other">Otro</option>
            </select>
          </label>

          {/* Separador */}
          <div className="hidden h-5 w-px bg-(--color-line) sm:block" />

          {/* Upload */}
          <label
            className={`
        group flex min-w-0 flex-1 cursor-pointer items-center gap-3
        rounded-lg border border-dashed px-3 py-2
        transition-colors
        ${
          uploading
            ? 'cursor-wait border-(--color-line) bg-(--color-surface-2)'
            : 'border-(--color-line) hover:border-(--color-copper) hover:bg-(--color-surface-2)'
        }
      `}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-(--color-surface-2)">
              {uploading ? (
                <Loader2
                  size={15}
                  className="animate-spin text-(--color-copper)"
                />
              ) : (
                <Upload
                  size={15}
                  className="text-(--color-ink-faint) transition-colors group-hover:text-(--color-copper)"
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {uploading ? 'Subiendo documento…' : 'Adjuntar documento'}
              </p>

              <p className="truncate text-xs text-(--color-ink-faint)">
                {uploading
                  ? 'Espera un momento'
                  : 'Selecciona un archivo para subirlo'}
              </p>
            </div>

            {!uploading && (
              <span className="hidden shrink-0 rounded-md border border-(--color-line) px-2 py-1 text-xs font-medium text-(--color-ink-soft) sm:block">
                Seleccionar
              </span>
            )}

            <input
              ref={fileRef}
              type="file"
              accept=".pdf,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"
              onChange={(e) => {
                const file = e.target.files?.[0]

                if (file) {
                  void handleUpload(file)
                }
              }}
              disabled={uploading}
              className="sr-only"
            />
          </label>
        </div>
      </div>
    </div>
  )
}
