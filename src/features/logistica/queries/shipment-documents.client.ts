import { uploadCommonDocument } from './common-document-upload.client'

/**
 * Sube un documento común (ej. el Bill of Lading) una sola vez y crea una
 * fila de `vehicle_documents` por cada vehículo activo del embarque, todas
 * apuntando al mismo objeto de Storage. Envoltorio delgado de
 * `uploadCommonDocument` (compartida con `customs-documents.client.ts`): acá
 * solo vive el prefijo de ruta propio de embarques y el mensaje de error
 * cuando no hay vehículos.
 */
export async function uploadShipmentDocument({
  shipmentId,
  vehicleIds,
  documentTypeId,
  file,
}: {
  shipmentId: string
  vehicleIds: string[]
  documentTypeId: string
  file: File
}): Promise<{ error?: string }> {
  if (vehicleIds.length === 0) {
    return { error: 'El embarque no tiene vehículos activos.' }
  }
  return uploadCommonDocument({
    pathPrefix: `shipments/${shipmentId}`,
    vehicleIds,
    documentTypeId,
    file,
  })
}
