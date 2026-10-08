'use client'

import { Check, Loader2, Lock, Trash2, X } from 'lucide-react'
import { fmtDate } from '@/lib/dates'
import { isDocumentInForce } from '@/features/logistica/lib/document-expiry'
import {
  acceptForMimeTypes,
  formatMimeGroupsLabel,
} from '@/features/configuracion/lib/document-mime-groups'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import { DocumentExpiryTag } from '../document-expiry-tag'
import { TypedUploadButton } from './typed-upload-button'

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente',
  uploaded: 'Por revisar',
  approved: 'Aprobado',
  rejected: 'Rechazado',
}
const STATUS_BADGE_CLASS: Record<string, string> = {
  uploaded: 'badge-copper',
  approved: 'badge-pine',
  rejected: 'badge-rust',
}

/**
 * Fila del checklist para un requisito que pide **más de un archivo** del
 * mismo tipo (`min_files > 1` o `max_files` fijado, A6) — a diferencia de
 * `DocumentChecklistRow`, que asume "un documento vigente, reemplazable".
 *
 * La base ya tolera varias filas vivas de `vehicle_documents` del mismo
 * `(vehicle_id, document_type_id)` (no hay `UNIQUE` sobre esas dos columnas:
 * un mismo tipo puede recargarse tras un rechazo, o puede haber hasta
 * `max_files` vivos a la vez). Esta fila deja de colapsar a "el vigente"
 * (`latestDocumentByType`) y muestra/gestiona la lista completa.
 */
export function MultiDocumentChecklistRow({
  requirement,
  documents,
  locked,
  lockedStateName,
  canWrite,
  uploadingTypeId,
  reviewingId,
  deletingId,
  onUpload,
  onReview,
  onDelete,
  embedded = false,
}: {
  requirement: VehicleDocumentRequirement
  /** Todos los documentos vivos de este tipo (`documentsByType`), created_at desc. */
  documents: VehicleDocumentRow[]
  locked: boolean
  lockedStateName: string
  canWrite: boolean
  uploadingTypeId: string | null
  reviewingId: string | null
  deletingId: string | null
  onUpload: (documentTypeId: string, file: File) => void
  onReview: (id: string, status: 'approved' | 'rejected') => void
  onDelete: (id: string) => void
  /** Dentro de una tarjeta que ya pone el nombre del tipo y su estado (el paso
   *  guiado): no repite el título ni la raya de abajo, deja sólo el formato y
   *  la cuenta, la lista de archivos y el «Agregar». */
  embedded?: boolean
}) {
  const isUploading = uploadingTypeId === requirement.documentTypeId
  // Paso 4: un aprobado vencido no cuenta, como en la base.
  const approvedCount = documents.filter(
    (d) => d.status === 'approved' && isDocumentInForce(d.expires_on),
  ).length
  const format = formatMimeGroupsLabel(requirement.allowedMimeTypes)
  const accept = acceptForMimeTypes(requirement.allowedMimeTypes)
  const countLabel =
    requirement.maxFiles != null
      ? `${approvedCount} de ${requirement.minFiles}-${requirement.maxFiles}`
      : requirement.minFiles > 1
        ? `${approvedCount} de ${requirement.minFiles}+ · sin tope`
        : `${approvedCount} aprobado${approvedCount === 1 ? '' : 's'} · sin tope`
  const caption = [format, countLabel].filter(Boolean).join(' · ')

  // `locked`: todavía no se puede pre-cargar para una fase futura — mismo
  // criterio que `DocumentChecklistRow`, sólo el texto cambia.
  if (locked) {
    return (
      <div className="flex items-center gap-3 border-b border-(--color-line)/60 py-2.5 last:border-b-0">
        <Lock size={14} className="text-(--color-ink-faint)" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium lg:truncate">
            {requirement.documentTypeName}
          </p>
          <p className="text-xs text-(--color-ink-faint) lg:truncate">
            {`Se pide en ${lockedStateName}${caption ? ` · ${caption}` : ''}`}
          </p>
        </div>
      </div>
    )
  }

  const atCap =
    requirement.maxFiles != null && documents.length >= requirement.maxFiles
  const hasRejected = documents.some((d) => d.status === 'rejected')

  return (
    <div
      className={
        embedded
          ? 'mt-2'
          : 'border-b border-(--color-line)/60 py-2.5 last:border-b-0'
      }
    >
      {embedded ? (
        caption && (
          <p className="mb-1.5 text-xs text-(--color-ink-faint)">{caption}</p>
        )
      ) : (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-sm font-medium lg:truncate">
            {requirement.documentTypeName}
          </p>
          <span className="shrink-0 text-xs text-(--color-ink-faint)">
            {caption}
          </span>
        </div>
      )}

      {documents.length === 0 ? (
        <p className="mb-1.5 text-xs text-(--color-ink-faint)">
          Nada subido todavía.
        </p>
      ) : (
        <div className="mb-1.5 space-y-1">
          {documents.map((d) => (
            <div
              key={d.id}
              className="flex items-center gap-2 rounded-lg bg-(--color-paper-soft) px-2 py-1.5"
            >
              <span
                className={`badge shrink-0 !text-[10px] ${STATUS_BADGE_CLASS[d.status] ?? ''}`}
              >
                {STATUS_LABEL[d.status] ?? d.status}
              </span>
              <div className="min-w-0 flex-1">
                {d.signedUrl ? (
                  <a
                    href={d.signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-xs text-(--color-copper) hover:underline"
                  >
                    {d.filename ?? 'Ver archivo'}
                  </a>
                ) : (
                  <span className="text-xs text-(--color-ink-faint)">
                    {d.filename ?? '—'}
                  </span>
                )}
                <span className="text-[10.5px] text-(--color-ink-faint)">
                  {fmtDate(d.created_at)}
                  {d.status === 'rejected' && d.notes ? ` · ${d.notes}` : ''}
                </span>
                <span className="block">
                  <DocumentExpiryTag
                    expiresOn={d.expires_on}
                    status={d.status}
                    typeExpiry={d.document_type_expiry}
                  />
                </span>
              </div>

              {canWrite && (
                <div className="flex shrink-0 items-center gap-1">
                  {d.status === 'uploaded' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onReview(d.id, 'approved')}
                        disabled={reviewingId === d.id}
                        className="btn btn-icon btn-icon-success"
                        title="Aprobar"
                      >
                        {reviewingId === d.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Check size={13} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onReview(d.id, 'rejected')}
                        disabled={reviewingId === d.id}
                        className="btn btn-icon btn-icon-danger"
                        title="Rechazar"
                      >
                        <X size={13} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(d.id)}
                    disabled={deletingId === d.id}
                    className="btn btn-icon btn-icon-danger"
                    title="Quitar"
                  >
                    {deletingId === d.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {canWrite && !atCap && (
        <TypedUploadButton
          documentTypeId={requirement.documentTypeId}
          className="btn btn-ghost btn-sm h-9"
          uploading={isUploading}
          {...(accept ? { accept } : {})}
          label="Agregar otro"
          onUpload={onUpload}
        />
      )}
      {atCap && (
        <p className="m-0 text-[11px] text-(--color-ink-faint)">
          Llegaste al máximo de {requirement.maxFiles} archivos
          {hasRejected && canWrite
            ? ': quitá uno rechazado para subir otro.'
            : '.'}
        </p>
      )}
    </div>
  )
}
