import { createClient } from '@/lib/supabase/client'
import { documentWriteError } from '../lib/document-expiry'

const BUCKET = 'vehicle-files'

// Mismos límites que el bucket (supabase/migrations/20260731100003_logistics_storage_bucket.sql).
// Duplicado de vehiculos/queries/vehicle-documents.client.ts a propósito: son
// features distintas y logistica ya depende de vehiculos en cero cosas —
// crear esa dependencia solo por esta constante invertiría el sentido de la
// dependencia real (vehiculos → logistica, para los permisos).
const MAX_FILE_BYTES = 20 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
])

function validateFile(file: File): string | null {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return 'Formato no admitido. Usa PDF, JPG, PNG, WEBP o HEIC.'
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'El archivo supera los 20MB.'
  }
  return null
}

/**
 * Sube SOLO el objeto al bucket y devuelve su ruta, sin registrar ninguna
 * fila. Existe para el caso en que las filas no las escribe el browser sino
 * una server action: «Registrar pago» tiene que insertar el documento **y** el
 * gasto en un orden concreto y poder deshacer el primero si el segundo falla,
 * y eso solo se puede ordenar del lado del servidor. La subida sigue siendo de
 * cliente porque el `bodySizeLimit` de las server actions es de 2 MB.
 *
 * Quien la llame se queda con la responsabilidad del rollback: si la fila que
 * iba a apuntar al objeto no se llegó a crear, hay que hacer
 * `remove([path])`. `uploadCommonDocument` es el ejemplo de abajo.
 */
export async function uploadDocumentObject({
  pathPrefix,
  file,
}: {
  pathPrefix: string
  file: File
}): Promise<{ path?: string; error?: string }> {
  const invalid = validateFile(file)
  if (invalid) {
    return { error: invalid }
  }
  const supabase = createClient()
  const path = `${pathPrefix}/${Date.now()}-${file.name}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    upsert: false,
    ...(file.type ? { contentType: file.type } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  return { path }
}

/** Borra un objeto huérfano — la subida salió bien pero su fila no. */
export async function removeDocumentObject(path: string): Promise<void> {
  const supabase = createClient()
  await supabase.storage.from(BUCKET).remove([path])
}

/**
 * Las fechas de un documento común de un tipo que VENCE: las mismas para las N filas, porque es un
 * solo papel. Un tipo que no vence no las lleva (`null`/ausente) y las filas nacen como siempre.
 */
export interface CommonDocumentExpiry {
  /** «Vence el» (`YYYY-MM-DD`). Vale todo ese día en La Paz. */
  expiresOn: string
  /** «Emitido el» (`YYYY-MM-DD`), opcional. */
  issuedOn: string | null
}

/**
 * Sube un documento UNA VEZ bajo `pathPrefix` y registra una fila de
 * `vehicle_documents` por cada vehículo de `vehicleIds`, todas apuntando al
 * mismo objeto de Storage. Compartido por embarques (`shipments/{id}/...`,
 * ej. Bill of Lading) y declaraciones aduaneras (`customs/{id}/...`, ej.
 * DUI/MIC-DTA) — la RLS de `storage.objects` para `vehicle-files` no depende
 * de la carpeta (solo de `bucket_id` + `has_permission('logistics.document.write')`,
 * ver README), así que el prefijo es puramente organizativo: no hace falta
 * fingir que el archivo es "de" un vehículo en particular.
 *
 * Compartir el objeto entre N filas es seguro desde `20260801120001`:
 * `deleteVehicleDocument` es borrado SUAVE y ya no toca Storage, así que
 * borrar el documento desde la ficha de un vehículo no afecta a los que
 * comparten el archivo. Sigue sin haber borrado masivo desde acá: sacar el
 * documento de todos los vehículos es borrarlo en cada ficha.
 */
export async function uploadCommonDocument({
  pathPrefix,
  vehicleIds,
  documentTypeId,
  file,
  expiry = null,
}: {
  pathPrefix: string
  vehicleIds: string[]
  documentTypeId: string
  file: File
  expiry?: CommonDocumentExpiry | null
}): Promise<{ error?: string }> {
  const uploaded = await uploadDocumentObject({ pathPrefix, file })
  if (uploaded.error != null || uploaded.path == null) {
    return { error: uploaded.error ?? 'No se pudo subir el archivo.' }
  }
  const path = uploaded.path

  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { error: insErr } = await supabase.from('vehicle_documents').insert(
    vehicleIds.map((vehicleId) => ({
      vehicle_id: vehicleId,
      document_type_id: documentTypeId,
      status: 'uploaded' as const,
      storage_path: path,
      filename: file.name,
      mime_type: file.type || null,
      size_bytes: file.size,
      uploaded_by: user?.id ?? null,
      ...(expiry
        ? {
            expires_on: expiry.expiresOn,
            ...(expiry.issuedOn ? { issued_at: expiry.issuedOn } : {}),
          }
        : {}),
    })),
  )
  if (insErr) {
    // El archivo ya subió pero ninguna fila se creó (p. ej. RLS) — no dejarlo huérfano.
    await removeDocumentObject(path)
    return { error: documentWriteError(insErr.message) }
  }
  return {}
}
