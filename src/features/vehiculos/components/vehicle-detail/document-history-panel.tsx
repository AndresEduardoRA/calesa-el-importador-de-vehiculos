'use client'

import { useRef, useState } from 'react'
import {
  CalendarClock,
  Loader2,
  FileText,
  Upload,
  Check,
  X,
  Trash2,
} from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Switch } from '@/components/ui/switch'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { serializeDateOnly } from '@/lib/dates'
import { fmtDate } from '@/lib/utils'
import { useVehicleDocuments } from '@/features/vehiculos/hooks/use-vehicle-documents'
import type { VehicleDocumentRow } from '@/features/vehiculos/queries/vehicle-logistics'
import type { DocumentType } from '@/types/database'
import { DocumentExpiryTag } from './document-expiry-tag'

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
 * Historial completo de documentos subidos (todos los estados, todos los
 * tipos, incluso los que ningún requisito de etapa pide) — el panel original
 * de logística, conservado como respaldo mientras `DocumentChecklistPanel`
 * (la superficie principal de subida) se asienta. Sigue siendo la única
 * manera de subir un tipo de documento que ningún `vehicle_state_requirements`
 * pide todavía.
 *
 * Paso 4 de «chapería, llegadas y vencimientos»: la subida acepta «Vence el» (opcional, en
 * cualquier tipo), cada documento con fecha la muestra bajo su estado, y un aprobado ofrece
 * «Corregir vencimiento» (o «Cargar vencimiento», si no tenía).
 */
export function DocumentHistoryPanel({
  vehicleId,
  documents,
  documentTypes,
  canWrite,
  oneFileTypeIds,
}: {
  vehicleId: string
  documents: VehicleDocumentRow[]
  documentTypes: DocumentType[]
  canWrite: boolean
  /** Tipos con un requisito de un archivo: aprobar uno nuevo ofrece archivar el anterior. */
  oneFileTypeIds?: ReadonlySet<string>
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [documentTypeId, setDocumentTypeId] = useState(
    documentTypes[0]?.id ?? '',
  )
  const [clientVisibleOnUpload, setClientVisibleOnUpload] = useState(false)
  const [expiryOnUpload, setExpiryOnUpload] = useState<Date | null>(null)
  const {
    uploadingTypeId,
    reviewingId,
    deletingId,
    handleUpload,
    handleReview,
    handleCorrectExpiry,
    handleSetClientVisible,
    handleDelete,
    dialog,
  } = useVehicleDocuments(vehicleId, undefined, {
    documents,
    ...(oneFileTypeIds ? { oneFileTypeIds } : {}),
  })
  const uploading = uploadingTypeId != null

  return (
    <div className="space-y-4">
      {dialog}
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileText size={16} className="text-(--color-copper)" /> Historial de
          documentos
        </h2>
      </div>

      {documents.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin documentos cargados.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-(--color-line) text-left text-xs text-(--color-ink-faint)">
                <th className="py-2 pr-3 font-medium">Tipo</th>
                <th className="py-2 pr-3 font-medium">Estado</th>
                <th className="py-2 pr-3 font-medium">Archivo</th>
                <th className="py-2 pr-3 font-medium">Cargado</th>
                <th className="py-2 pr-3 font-medium">Cliente</th>
                {canWrite && <th className="py-2 text-right font-medium" />}
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id} className="border-b border-(--color-line)/60">
                  <td className="py-2 pr-3">{d.document_type_name}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`badge ${STATUS_BADGE_CLASS[d.status] ?? ''}`}
                    >
                      {STATUS_LABEL[d.status] ?? d.status}
                    </span>
                    {d.expires_on && (
                      <span className="mt-1 block">
                        <DocumentExpiryTag
                          expiresOn={d.expires_on}
                          status={d.status}
                        />
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {d.signedUrl ? (
                      <a
                        href={d.signedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-(--color-copper) hover:underline"
                      >
                        {d.filename ?? 'Ver archivo'}
                      </a>
                    ) : (
                      <span className="text-(--color-ink-faint)">—</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-(--color-ink-soft)">
                    {fmtDate(d.created_at)}
                  </td>
                  <td className="py-2 pr-3">
                    {canWrite && d.document_type_client_visible_allowed ? (
                      <Switch
                        checked={d.is_client_visible}
                        onChange={(next) => handleSetClientVisible(d.id, next)}
                        ariaLabel="Visible para el cliente"
                        size="sm"
                      />
                    ) : canWrite ? (
                      <span className="text-xs text-(--color-ink-faint)">
                        No disponible para este tipo
                      </span>
                    ) : d.is_client_visible ? (
                      <span className="badge badge-pine !text-[10.5px]">
                        Visible
                      </span>
                    ) : (
                      <span className="text-(--color-ink-faint)">—</span>
                    )}
                  </td>
                  {canWrite && (
                    <td className="py-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {d.status === 'uploaded' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleReview(d.id, 'approved')}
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
                              onClick={() => handleReview(d.id, 'rejected')}
                              disabled={reviewingId === d.id}
                              className="btn btn-icon btn-icon-danger"
                              title="Rechazar"
                            >
                              <X size={13} />
                            </button>
                          </>
                        )}
                        {d.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => handleCorrectExpiry(d.id)}
                            className="btn btn-icon"
                            title={
                              d.expires_on
                                ? 'Corregir vencimiento'
                                : 'Cargar vencimiento'
                            }
                            aria-label={
                              d.expires_on
                                ? 'Corregir vencimiento'
                                : 'Cargar vencimiento'
                            }
                          >
                            <CalendarClock size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(d.id)}
                          disabled={deletingId === d.id}
                          className="btn btn-icon btn-icon-danger"
                          title="Eliminar"
                        >
                          {deletingId === d.id ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Trash2 size={13} />
                          )}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canWrite && documentTypes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-(--color-line) pt-3">
          <div className="min-w-0">
            <Field label="Tipo de documento">
              <select
                value={documentTypeId}
                onChange={(e) => setDocumentTypeId(e.target.value)}
                className="select text-sm sm:w-auto"
              >
                {documentTypes.map((dt) => (
                  <option key={dt.id} value={dt.id}>
                    {dt.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {/* Paso 4: en su propia fila y a la izquierda. El calendario se abre desde el borde
              izquierdo del campo; a la derecha de la fila, dentro del cajón, se salía de la pantalla. */}
          <div className="basis-full">
            <div className="max-w-60">
              <Field label="Vence el (opcional)">
                <DateTimePicker
                  mode="date"
                  value={expiryOnUpload}
                  onChange={setExpiryOnUpload}
                  placeholder="Sin vencimiento"
                />
              </Field>
            </div>
          </div>
          <label className="flex items-center gap-1.5 text-sm whitespace-nowrap text-(--color-ink-soft)">
            <input
              type="checkbox"
              checked={clientVisibleOnUpload}
              onChange={(e) => setClientVisibleOnUpload(e.target.checked)}
            />
            Visible para el cliente
          </label>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file && documentTypeId) {
                void handleUpload(
                  documentTypeId,
                  file,
                  clientVisibleOnUpload,
                  expiryOnUpload ? serializeDateOnly(expiryOnUpload) : null,
                ).then(() => {
                  if (fileRef.current) {
                    fileRef.current.value = ''
                  }
                  setClientVisibleOnUpload(false)
                  setExpiryOnUpload(null)
                })
              }
            }}
            disabled={uploading}
            className="min-w-0 max-w-full text-sm"
          />
          {uploading ? (
            <Loader2
              size={14}
              className="animate-spin text-(--color-ink-faint)"
            />
          ) : (
            <Upload size={14} className="text-(--color-ink-faint)" />
          )}
        </div>
      )}
    </div>
  )
}
