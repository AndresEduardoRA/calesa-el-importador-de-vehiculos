'use client'

import { useRef } from 'react'
import { Check, Circle, Clock, Loader2, Lock, X } from 'lucide-react'
import { fmtDate } from '@/lib/dates'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'

type RowStatus =
  'locked' | 'empty' | 'uploading' | 'uploaded' | 'approved' | 'rejected'

function StatusIcon({ status }: { status: RowStatus }) {
  switch (status) {
    case 'locked':
      return <Lock size={14} className="text-(--color-ink-faint)" />
    case 'empty':
      return <Circle size={14} className="text-(--color-ink-faint)" />
    case 'uploading':
      return (
        <Loader2 size={14} className="animate-spin text-(--color-ink-faint)" />
      )
    case 'uploaded':
      return <Clock size={14} className="text-(--color-copper)" />
    case 'approved':
      return <Check size={14} className="text-(--color-pine)" />
    case 'rejected':
      return <X size={14} className="text-(--color-rust)" />
  }
}

/**
 * Una fila del checklist documental (`DocumentChecklistPanel`). Es su propio
 * componente y no un helper sin estado porque cada fila necesita su propio
 * input de archivo oculto (un `useRef` por fila) — el `documentTypeId` viene
 * fijo en el botón, nunca hay un `<select>` (2.4.2 del rediseño de logística).
 */
export function DocumentChecklistRow({
  requirement,
  document,
  locked,
  lockedStateName,
  canWrite,
  uploadingTypeId,
  reviewingId,
  onUpload,
  onReview,
}: {
  requirement: VehicleDocumentRequirement
  /** El documento vivo más reciente de este tipo, si hay. */
  document: VehicleDocumentRow | undefined
  locked: boolean
  lockedStateName: string
  canWrite: boolean
  uploadingTypeId: string | null
  reviewingId: string | null
  onUpload: (documentTypeId: string, file: File) => void
  onReview: (id: string, status: 'approved' | 'rejected') => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const isUploading = uploadingTypeId === requirement.documentTypeId

  const status: RowStatus = locked
    ? 'locked'
    : isUploading
      ? 'uploading'
      : !document
        ? 'empty'
        : document.status === 'approved'
          ? 'approved'
          : document.status === 'rejected'
            ? 'rejected'
            : document.status === 'uploaded'
              ? 'uploaded'
              : 'empty'

  const metaText =
    status === 'locked'
      ? `Se pide en ${lockedStateName}`
      : status === 'empty'
        ? 'Falta'
        : status === 'uploading'
          ? 'Subiendo…'
          : status === 'uploaded'
            ? 'Por revisar'
            : status === 'approved'
              ? `Aprobado${document?.reviewed_at ? ` · ${fmtDate(document.reviewed_at)}` : ''}`
              : `Rechazado${document?.notes ? `: ${document.notes}` : ''}`

  function triggerUpload() {
    fileRef.current?.click()
  }

  return (
    <div className="flex items-center gap-3 border-b border-(--color-line)/60 py-2.5 last:border-b-0">
      <StatusIcon status={status} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {requirement.documentTypeName}
        </p>
        <p
          className={
            status === 'rejected'
              ? 'truncate text-xs text-(--color-rust)'
              : 'truncate text-xs text-(--color-ink-faint)'
          }
        >
          {metaText}
        </p>
      </div>

      {status === 'uploading' && (
        <div className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-(--color-line)">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-(--color-copper)" />
        </div>
      )}

      <div className="flex shrink-0 items-center gap-1">
        {document?.signedUrl && (
          <a
            href={document.signedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost btn-sm"
          >
            Ver
          </a>
        )}

        {canWrite && status === 'uploaded' && document && (
          <>
            <button
              type="button"
              onClick={() => onReview(document.id, 'approved')}
              disabled={reviewingId === document.id}
              className="btn btn-icon btn-icon-success"
              title="Aprobar"
            >
              {reviewingId === document.id ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Check size={13} />
              )}
            </button>
            <button
              type="button"
              onClick={() => onReview(document.id, 'rejected')}
              disabled={reviewingId === document.id}
              className="btn btn-icon btn-icon-danger"
              title="Rechazar"
            >
              <X size={13} />
            </button>
          </>
        )}

        {canWrite &&
          (status === 'empty' ||
            status === 'rejected' ||
            status === 'approved') && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) {
                    onUpload(requirement.documentTypeId, file)
                  }
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                onClick={triggerUpload}
                className="btn btn-ghost btn-sm"
              >
                {status === 'empty' && `Subir ${requirement.documentTypeName}`}
                {status === 'rejected' && 'Volver a subir'}
                {status === 'approved' && 'Reemplazar'}
              </button>
            </>
          )}
      </div>
    </div>
  )
}
