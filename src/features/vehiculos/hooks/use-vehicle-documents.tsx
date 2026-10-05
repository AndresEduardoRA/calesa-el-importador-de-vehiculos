'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { useConfirm, usePrompt } from '@/components/ui/use-confirm'
import {
  deleteVehicleDocument,
  setVehicleDocumentClientVisible,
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
  const [uploadingTypeId, setUploadingTypeId] = useState<string | null>(null)
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const { confirm, dialog: confirmDialog } = useConfirm()
  const { promptText, dialog: promptDialog } = usePrompt()

  function afterChange() {
    if (onChanged) {
      onChanged()
    } else {
      router.refresh()
    }
  }

  async function handleUpload(
    documentTypeId: string,
    file: File,
    isClientVisible = false,
  ) {
    setUploadingTypeId(documentTypeId)
    const res = await uploadVehicleDocument({
      vehicleId,
      documentTypeId,
      file,
      isClientVisible,
    })
    setUploadingTypeId(null)
    if (res.error) {
      toast.error(res.error)
      return res
    }
    toast.success('Documento subido')
    afterChange()
    return res
  }

  /**
   * Al rechazar, pide el motivo antes de mutar (2.4.3 del rediseño de
   * logística) — un `notes` vacío se guarda como `undefined`, no como cadena
   * vacía, y cancelar el prompt no llama a la mutación.
   */
  async function handleReview(id: string, status: 'approved' | 'rejected') {
    let notes: string | undefined
    if (status === 'rejected') {
      const reason = await promptText('Motivo del rechazo', {
        title: 'Rechazar documento',
        placeholder: 'Ej: DUI ilegible',
        confirmLabel: 'Rechazar',
      })
      // Cancelar (`null`) y enviar vacío (`''`) no rechazan: el motivo se pide.
      if (!reason) {
        return
      }
      notes = reason
    }
    setReviewingId(id)
    const res = await setVehicleDocumentStatus(id, status, notes)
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

  async function handleSetClientVisible(id: string, visible: boolean) {
    const res = await setVehicleDocumentClientVisible(id, visible)
    if (res.error) {
      toast.error(res.error)
      return
    }
    afterChange()
  }

  async function handleDelete(id: string) {
    if (!(await confirm('¿Eliminar este documento?'))) {
      return
    }
    setDeletingId(id)
    const res = await deleteVehicleDocument(id)
    setDeletingId(null)
    if (res.error) {
      toastError(res.error)
      return
    }
    toast.success('Documento eliminado')
    afterChange()
  }

  return {
    uploadingTypeId,
    reviewingId,
    deletingId,
    handleUpload,
    handleReview,
    handleSetClientVisible,
    handleDelete,
    dialog: (
      <>
        {confirmDialog}
        {promptDialog}
      </>
    ),
  }
}
