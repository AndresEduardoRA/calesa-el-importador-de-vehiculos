'use client'

import { CalendarX, Check, Circle, Clock, Loader2, Lock, X } from 'lucide-react'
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

type RowStatus =
  | 'locked'
  | 'empty'
  | 'uploading'
  | 'uploaded'
  | 'approved'
  | 'expired'
  | 'rejected'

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
    case 'expired':
      return <CalendarX size={14} className="text-(--color-rust)" />
    case 'rejected':
      return <X size={14} className="text-(--color-rust)" />
  }
}

/**
 * Una fila del checklist documental (`DocumentChecklistPanel`).
 *
 * El input de archivo oculto y el `documentTypeId` fijo en el botón viven en
 * `TypedUploadButton`, compartido con la tarjeta `Ahora` de la página de
 * logística: son el mismo gesto y tienen que aceptar los mismos formatos.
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
  onRequestRenewal,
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
  /** Paso 5: «Pedir renovación» de un tipo que vence en modo «Pedir la renovación». */
  onRequestRenewal?: (documentTypeId: string) => void
}) {
  // Paso 5: si el tipo vence (del requisito; si no, del documento, que lo trae aunque esté jubilado).
  const typeExpiry =
    requirement.documentTypeExpiry ?? document?.document_type_expiry ?? null
  const isUploading = uploadingTypeId === requirement.documentTypeId

  const status: RowStatus = locked
    ? 'locked'
    : isUploading
      ? 'uploading'
      : !document
        ? 'empty'
        : document.status === 'approved'
          ? isDocumentInForce(document.expires_on)
            ? 'approved'
            : 'expired'
          : document.status === 'rejected'
            ? 'rejected'
            : document.status === 'uploaded'
              ? 'uploaded'
              : 'empty'

  const lockedFormat = formatMimeGroupsLabel(requirement.allowedMimeTypes)
  const accept = acceptForMimeTypes(requirement.allowedMimeTypes)
  const metaText =
    status === 'locked'
      ? `Se pide en ${lockedStateName}${lockedFormat ? ` · ${lockedFormat}` : ''}`
      : status === 'empty'
        ? 'Falta'
        : status === 'uploading'
          ? 'Subiendo…'
          : status === 'uploaded'
            ? 'Por revisar'
            : status === 'approved'
              ? `Aprobado${document?.reviewed_at ? ` · ${fmtDate(document.reviewed_at)}` : ''}`
              : status === 'expired'
                ? null
                : `Rechazado${document?.notes ? `: ${document.notes}` : ''}`

  return (
    <div className="flex items-center gap-3 border-b border-(--color-line)/60 py-2.5 last:border-b-0">
      <StatusIcon status={status} />
      <div className="min-w-0 flex-1">
        {/* `lg:truncate`, no `truncate`: en la hoja inferior de teléfono la
            fila mide ~200 px de texto útil y «Comprobante de retiro de
            subasta» se cortaba a la mitad. En escritorio sigue truncando
            igual que siempre. */}
        <p className="text-sm font-medium lg:truncate">
          {requirement.documentTypeName}
        </p>
        {metaText != null && (
          <p
            className={
              status === 'rejected'
                ? 'text-xs text-(--color-rust) lg:truncate'
                : 'text-xs text-(--color-ink-faint) lg:truncate'
            }
          >
            {metaText}
          </p>
        )}
        {/* Paso 4: el vencimiento, si lo tiene. Un aprobado vencido dice «Vencido el … · no
            cuenta para pasar de fase» en vez de «Aprobado»: el rechazo de la base no lo dice. */}
        {document && status !== 'locked' && status !== 'uploading' && (
          <DocumentExpiryTag
            expiresOn={document.expires_on}
            status={document.status}
            typeExpiry={typeExpiry}
          />
        )}
        {/* Paso 5: en un tipo «Pedir la renovación», el pedido a alguien del equipo. Va como enlace
            bajo el texto y no como otro botón: a 375 px la fila no tiene lugar para un tercero. */}
        {canWrite &&
          onRequestRenewal &&
          typeExpiry?.mode === 'request' &&
          document?.status === 'approved' &&
          status !== 'locked' && (
            <button
              type="button"
              onClick={() => onRequestRenewal(requirement.documentTypeId)}
              className="mt-0.5 block text-left text-xs font-medium text-(--color-copper-ink) hover:underline"
            >
              Pedir renovación
            </button>
          )}
      </div>

      {status === 'uploading' && (
        <div className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-(--color-line)">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-(--color-copper)" />
        </div>
      )}

      {/* `h-11`/`size-11` (44px): el mínimo tocable en teléfono. Solo acá —los
          botones de `.btn-icon`/`.btn-sm` de otros paneles (`ExpensesPanel`,
          etc.) se quedan en su tamaño de siempre, no es un cambio a la clase
          compartida. */}
      <div className="flex shrink-0 items-center gap-1">
        {document?.signedUrl && (
          <a
            href={document.signedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost btn-sm h-11"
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
              className="btn btn-icon btn-icon-success size-11"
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
              className="btn btn-icon btn-icon-danger size-11"
              title="Rechazar"
            >
              <X size={13} />
            </button>
          </>
        )}

        {canWrite &&
          (status === 'empty' ||
            status === 'rejected' ||
            status === 'approved' ||
            status === 'expired') && (
            <TypedUploadButton
              documentTypeId={requirement.documentTypeId}
              className="btn btn-ghost btn-sm h-11"
              {...(accept ? { accept } : {})}
              label={
                status === 'empty' ? (
                  <>
                    Subir
                    <span className="hidden lg:inline">
                      {' '}
                      {requirement.documentTypeName}
                    </span>
                  </>
                ) : status === 'rejected' ? (
                  'Volver a subir'
                ) : typeExpiry?.mode === 'renew' ? (
                  // Paso 5: el archivo elegido espera en el diálogo, que pide «Vence el».
                  'Renovar'
                ) : (
                  'Reemplazar'
                )
              }
              onUpload={onUpload}
            />
          )}
      </div>
    </div>
  )
}
