import {
  uploadCommonDocument,
  uploadDocumentObject,
  type CommonDocumentExpiry,
} from './common-document-upload.client'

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
  expiry = null,
}: {
  declarationId: string
  vehicleIds: string[]
  documentTypeId: string
  file: File
  /** Las fechas, si el tipo vence: van iguales a las N filas. */
  expiry?: CommonDocumentExpiry | null
}): Promise<{ error?: string }> {
  if (vehicleIds.length === 0) {
    return { error: 'La declaración no tiene vehículos activos.' }
  }
  return uploadCommonDocument({
    pathPrefix: `customs/${declarationId}`,
    vehicleIds,
    documentTypeId,
    file,
    expiry,
  })
}

/**
 * Sube el comprobante de pago de tributos y devuelve su ruta, **sin** crear
 * ninguna fila: las dos que hacen falta —el `vehicle_documents` de cada
 * vehículo y su `vehicle_expenses`— las escribe `registerCustomsTaxPayment`
 * del lado del servidor, que es el único lugar donde se las puede ordenar y
 * deshacer si la segunda falla.
 *
 * La subida es de cliente porque el `bodySizeLimit` de las server actions es
 * de 2 MB. Si la action falla, devuelve la ruta para que el llamante llame a
 * `removeDocumentObject` y no quede un objeto huérfano (capa 2 de las cuatro
 * de `.claude/rules/imagenes.md`).
 */
export async function uploadCustomsTaxReceipt({
  declarationId,
  file,
}: {
  declarationId: string
  file: File
}): Promise<{ path?: string; error?: string }> {
  return uploadDocumentObject({ pathPrefix: `customs/${declarationId}`, file })
}
