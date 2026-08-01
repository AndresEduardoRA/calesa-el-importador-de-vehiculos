'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { uploadShipmentDocument } from '../../queries/shipment-documents.client'
import type { ShipmentVehicleRow } from '../../types'
import type { DocumentType } from '@/types/database'

/**
 * Sube un documento común (ej. el Bill of Lading) una sola vez y crea una
 * fila de `vehicle_documents` por cada vehículo activo del embarque, todas
 * apuntando al mismo objeto de Storage. Ver el aviso de riesgo de borrado en
 * `shipment-documents.client.ts` y el README de `logistica`.
 */
export function CommonDocumentModal({
  open,
  onClose,
  shipmentId,
  vehicles,
  documentTypes,
}: {
  open: boolean
  onClose: () => void
  shipmentId: string
  vehicles: ShipmentVehicleRow[]
  documentTypes: DocumentType[]
}) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [documentTypeId, setDocumentTypeId] = useState(
    documentTypes[0]?.id ?? '',
  )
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
    setError(null)
    setUploading(true)
    const res = await uploadShipmentDocument({
      shipmentId,
      vehicleIds: vehicles.map((v) => v.vehicleId),
      documentTypeId,
      file,
    })
    setUploading(false)
    if (res.error) {
      setError(res.error)
      return
    }
    toast.success(`Documento cargado en ${vehicles.length} vehículo(s)`)
    router.refresh()
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Documento común" size="sm">
      <div className="space-y-3">
        <p className="text-sm text-(--color-ink-soft)">
          Se sube una sola vez y queda registrado en los {vehicles.length}{' '}
          vehículo(s) activos del embarque (ej. el Bill of Lading).
        </p>

        <Field label="Tipo de documento *">
          <select
            value={documentTypeId}
            onChange={(e) => setDocumentTypeId(e.target.value)}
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

        {error && <p className="text-sm text-(--color-rust)">{error}</p>}

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="button"
            onClick={handleUpload}
            disabled={uploading || vehicles.length === 0}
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
