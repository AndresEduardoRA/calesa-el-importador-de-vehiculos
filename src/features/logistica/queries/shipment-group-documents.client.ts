import {
  uploadCommonDocument,
  type CommonDocumentExpiry,
} from './common-document-upload.client'

/**
 * El tramo de la ruta de Storage de un embarque: la referencia con sólo letras, números, `.`, `_`
 * y `-` (un BL puede traer `/` o espacios, que en una clave de Storage abren carpetas o se
 * escapan). Que dos referencias distintas caigan en la misma carpeta no rompe nada: el objeto se
 * nombra además por la hora, y cada fila de `vehicle_documents` guarda su ruta.
 */
export function shipmentGroupStorageSegment(reference: string): string {
  const clean = reference
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return clean || 'sin-referencia'
}

/**
 * Sube un documento común (ej. el Bill of Lading) una sola vez y crea una
 * fila de `vehicle_documents` por cada vehículo del embarque, todas
 * apuntando al mismo objeto de Storage. Envoltorio delgado de
 * `uploadCommonDocument` (compartida con `customs-documents.client.ts`): acá
 * solo vive el prefijo de ruta propio de embarques —`shipments/ref/<referencia>`,
 * bajo el mismo `shipments/` de los documentos comunes de antes, que la política
 * de logística de `vehicle-files` ya cubre— y el mensaje cuando no hay vehículos.
 */
export async function uploadShipmentGroupDocument({
  reference,
  vehicleIds,
  documentTypeId,
  file,
  expiry = null,
}: {
  reference: string
  vehicleIds: string[]
  documentTypeId: string
  file: File
  /** Las fechas, si el tipo vence: van iguales a las N filas. */
  expiry?: CommonDocumentExpiry | null
}): Promise<{ error?: string }> {
  if (vehicleIds.length === 0) {
    return { error: 'El embarque no tiene vehículos.' }
  }
  return uploadCommonDocument({
    pathPrefix: `shipments/ref/${shipmentGroupStorageSegment(reference)}`,
    vehicleIds,
    documentTypeId,
    file,
    expiry,
  })
}
