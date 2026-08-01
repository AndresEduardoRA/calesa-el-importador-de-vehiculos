'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  deleteVehicleDocument,
  setVehicleDocumentStatus,
  uploadVehicleDocument,
} from '@/features/vehiculos/queries/vehicle-documents.client'

/**
 * Subida, revisión y borrado de documentos de un vehículo. Las mutaciones
 * (storage + tabla) viven en `queries/vehicle-documents.client` porque tocan
 * Storage directamente desde el browser — mismo patrón que
 * `use-quote-attachments.ts` en cotizaciones.
 *
 * `onChanged` lo usa el resumen del drawer (fetch cliente propio, no depende
 * de `router.refresh()`); la ficha completa no lo pasa y usa el refresh.
 */
export function useVehicleDocuments(
  vehicleId: string,
  onChanged?: (() => void) | undefined,
) {
  const router = useRouter()
  const [uploading, setUploading] = useState(false)
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  function afterChange() {
    if (onChanged) {
      onChanged()
    } else {
      router.refresh()
    }
  }

  async function handleUpload(documentTypeId: string, file: File) {
    setUploading(true)
    const res = await uploadVehicleDocument({ vehicleId, documentTypeId, file })
    setUploading(false)
    if (res.error) {
      toast.error(res.error)
      return res
    }
    toast.success('Documento subido')
    afterChange()
    return res
  }

  async function handleReview(id: string, status: 'approved' | 'rejected') {
    setReviewingId(id)
    const res = await setVehicleDocumentStatus(id, status)
    setReviewingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      status === 'approved' ? 'Documento aprobado' : 'Documento rechazado',
    )
    afterChange()
  }

  async function handleDelete(id: string, storagePath: string | null) {
    if (!(await confirm('¿Eliminar este documento?'))) {
      return
    }
    setDeletingId(id)
    const res = await deleteVehicleDocument(id, storagePath)
    setDeletingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Documento eliminado')
    afterChange()
  }

  return {
    uploading,
    reviewingId,
    deletingId,
    handleUpload,
    handleReview,
    handleDelete,
    dialog,
  }
}
