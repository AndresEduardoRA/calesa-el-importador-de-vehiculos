'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import type { DocumentType } from '@/types/database'
import {
  documentTypeExpiry,
  validateUploadExpiry,
} from '../../lib/document-expiry'
import type { CommonDocumentExpiry } from '../../queries/common-document-upload.client'
import {
  DocumentExpiryFields,
  useDocumentExpiryDraft,
} from './document-expiry-fields'

/**
 * Sube un documento común (ej. el Bill of Lading de un embarque, o la DUI de
 * una declaración aduanera) una sola vez y lo aplica a los N vehículos
 * activos de la entidad — mecánica idéntica en ambos casos (1 objeto de
 * Storage, N filas de `vehicle_documents`); lo único que cambia es quién
 * sube (`onUpload`, ya resuelve el prefijo de ruta y el `revalidatePath` de
 * cada feature). Este componente no sabe de qué entidad viene.
 *
 * Si el tipo elegido VENCE (`document_types.expiry_mode`), pide «Vence el» (prellenado con la
 * vigencia sugerida del tipo) y «Emitido el (opcional)», los mismos campos y mensajes de la subida
 * individual, y `onUpload` los recibe para escribirlos en las N filas. Un tipo que no vence sube sin
 * fechas, como siempre.
 */
export function CommonDocumentModal({
  open,
  onClose,
  vehicleCount,
  documentTypes,
  onUpload,
}: {
  open: boolean
  onClose: () => void
  vehicleCount: number
  documentTypes: DocumentType[]
  onUpload: (
    file: File,
    documentTypeId: string,
    expiry: CommonDocumentExpiry | null,
  ) => Promise<{ error?: string }>
}) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [documentTypeId, setDocumentTypeId] = useState(
    documentTypes[0]?.id ?? '',
  )
  const typeExpiry = documentTypeExpiry(
    documentTypes.find((dt) => dt.id === documentTypeId),
  )
  const draft = useDocumentExpiryDraft(typeExpiry?.validityDays ?? null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleUpload() {
    const file = fileRef.current?.files?.[0]
    if (!file) {
      setError('Elegí un archivo primero.')
      return
    }
    if (!documentTypeId) {
      setError('Elegí el tipo de documento.')
      return
    }
    let expiry: CommonDocumentExpiry | null = null
    if (typeExpiry) {
      const invalid = validateUploadExpiry(draft.expiresOn, draft.issuedOn)
      if (invalid || !draft.expiresOn) {
        setError(invalid)
        return
      }
      expiry = { expiresOn: draft.expiresOn, issuedOn: draft.issuedOn }
    }
    setError(null)
    setUploading(true)
    const res = await onUpload(file, documentTypeId, expiry)
    setUploading(false)
    if (res.error) {
      setError(res.error)
      return
    }
    draft.reset(typeExpiry?.validityDays ?? null, false)
    toast.success(`Documento cargado en ${vehicleCount} vehículo(s)`)
    router.refresh()
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Documento común" size="sm">
      <div className="space-y-3">
        <p className="text-sm text-(--color-ink-soft)">
          Se sube una sola vez y queda registrado en los {vehicleCount}{' '}
          vehículo(s) activos.
        </p>

        <Field label="Tipo de documento *">
          <select
            value={documentTypeId}
            onChange={(e) => {
              setDocumentTypeId(e.target.value)
              draft.reset(
                documentTypeExpiry(
                  documentTypes.find((dt) => dt.id === e.target.value),
                )?.validityDays ?? null,
              )
              setError(null)
            }}
            className="select"
          >
            <option value="" disabled>
              Elegir tipo…
            </option>
            {documentTypes.map((dt) => (
              <option key={dt.id} value={dt.id}>
                {dt.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Archivo *">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif"
            disabled={uploading}
            className="text-sm"
          />
        </Field>

        {typeExpiry && (
          <DocumentExpiryFields
            draft={draft}
            typeExpiry={typeExpiry}
            onEdit={() => setError(null)}
          />
        )}

        {error && <p className="text-sm text-(--color-rust)">{error}</p>}

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="button"
            onClick={handleUpload}
            disabled={uploading || vehicleCount === 0}
            className="btn btn-copper btn-sm"
          >
            {uploading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Upload size={14} />
            )}
            Subir y aplicar a todos
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  )
}
