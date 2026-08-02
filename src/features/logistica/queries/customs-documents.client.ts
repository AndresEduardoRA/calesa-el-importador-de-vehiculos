import { uploadCommonDocument } from './common-document-upload.client'

/**
 * Sube un documento común (ej. la DUI o el MIC/DTA) una sola vez y crea una
 * fila de `vehicle_documents` por cada vehículo activo de la declaración,
 * todas apuntando al mismo objeto de Storage. Envoltorio delgado de
 * `uploadCommonDocument` (compartida con `shipment-documents.client.ts`).
 */
export async function uploadCustomsDocument({
  declarationId,
  vehicleIds,
  documentTypeId,
  file,
}: {
  declarationId: string
  vehicleIds: string[]
  documentTypeId: string
  file: File
}): Promise<{ error?: string }> {
  if (vehicleIds.length === 0) {
    return { error: 'La declaración no tiene vehículos activos.' }
  }
  return uploadCommonDocument({
    pathPrefix: `customs/${declarationId}`,
    vehicleIds,
    documentTypeId,
    file,
  })
}
