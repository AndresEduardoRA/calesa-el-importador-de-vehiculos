'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  deleteCatalogVehicleFile,
  uploadCatalogVehicleFile,
} from '@/features/catalogo/queries/catalog-vehicle-files.client'

/**
 * Subida y borrado de archivos de ficha técnica de un vehículo del catálogo
 * China. Las queries (storage + tabla) viven en
 * `queries/catalog-vehicle-files.client`; la presentación en `FichaTecnicaTab`.
 */
export function useCatalogVehicleFiles(
  catalogVehicleId: string,
  onChanged: () => void,
) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  async function handleUpload(file: File) {
    setUploading(true)
    const res = await uploadCatalogVehicleFile({ catalogVehicleId, file })
    setUploading(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Archivo subido')
    if (fileRef.current) {
      fileRef.current.value = ''
    }
    onChanged()
  }

  async function handleDelete(id: string, storagePath: string) {
    if (!(await confirm('¿Eliminar este archivo?'))) {
      return
    }
    setDeletingId(id)
    const res = await deleteCatalogVehicleFile(id, storagePath)
    setDeletingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Archivo eliminado')
    onChanged()
  }

  return {
    fileRef,
    uploading,
    deletingId,
    handleUpload,
    handleDelete,
    dialog,
  }
}
