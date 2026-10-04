'use client'

import { Check, ExternalLink, Loader2, Trash2, X } from 'lucide-react'
import {
  STATUS_LABEL,
  formatFileSize,
  type DocumentFileData,
  type DocumentStatus,
} from '../../../lib/item-documents'

const STATUS_BADGE: Record<DocumentStatus, string> = {
  pending: 'badge',
  uploaded: 'badge badge-copper',
  approved: 'badge badge-pine',
  rejected: 'badge badge-rust',
}

/**
 * Un archivo de un repuesto: su nombre (que lo abre), tamaño, estado y —con
 * `parts.document.write`— aprobar, rechazar y borrar. Presentacional: lo que pasa
 * al apretar es del panel. Genérico sobre la forma del archivo: lo usa también la
 * ficha de una unidad China (C5), con su `china.document.write`.
 */
export function DocumentFileRow<T extends DocumentFileData>({
  doc,
  canWrite,
  busy,
  onOpen,
  onReview,
  onDelete,
}: {
  doc: T
  canWrite: boolean
  /** Una acción sobre este archivo está en vuelo. */
  busy: boolean
  onOpen: (doc: T) => void
  onReview: (doc: T, status: 'approved' | 'rejected') => void
  onDelete: (doc: T) => void
}) {
  const name = doc.filename ?? 'Archivo sin nombre'
  return (
    <li
      data-document-id={doc.id}
      data-document-status={doc.status}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-(--color-line)/60 py-2 text-[13px] first:border-t-0"
    >
      <div className="min-w-0 flex-1">
        {doc.hasFile ? (
          <button
            type="button"
            onClick={() => onOpen(doc)}
            className="inline-flex max-w-full items-center gap-1 truncate text-left font-medium text-(--color-ink) hover:text-(--color-copper) hover:underline"
            title="Abrir el archivo"
          >
            <span className="truncate">{name}</span>
            <ExternalLink size={12} aria-hidden className="shrink-0" />
          </button>
        ) : (
          <span className="font-medium text-(--color-ink-soft)">{name}</span>
        )}
        {doc.sizeBytes != null && (
          <span className="tabular ml-2 text-[11.5px] text-(--color-ink-faint)">
            {formatFileSize(doc.sizeBytes)}
          </span>
        )}
      </div>

      <span className={STATUS_BADGE[doc.status]}>
        {STATUS_LABEL[doc.status]}
      </span>

      {canWrite && (
        <div className="flex items-center gap-1">
          {busy && (
            <Loader2
              size={14}
              className="animate-spin text-(--color-ink-faint)"
              aria-label="Guardando"
            />
          )}
          {doc.status !== 'approved' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onReview(doc, 'approved')}
              aria-label={`Aprobar ${name}`}
              className="btn btn-ghost btn-sm"
            >
              <Check size={13} aria-hidden /> Aprobar
            </button>
          )}
          {doc.status !== 'rejected' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onReview(doc, 'rejected')}
              aria-label={`Rechazar ${name}`}
              className="btn btn-ghost btn-sm"
            >
              <X size={13} aria-hidden /> Rechazar
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => onDelete(doc)}
            aria-label={`Borrar ${name}`}
            title="Borrar"
            className="btn btn-ghost btn-sm"
          >
            <Trash2 size={13} aria-hidden />
          </button>
        </div>
      )}
    </li>
  )
}
