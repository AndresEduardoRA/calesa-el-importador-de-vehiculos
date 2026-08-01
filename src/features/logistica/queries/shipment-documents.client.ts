import { createClient } from '@/lib/supabase/client'

const BUCKET = 'vehicle-files'

// Mismos límites que el bucket (supabase/migrations/20260731100003_logistics_storage_bucket.sql).
// Duplicado de vehiculos/queries/vehicle-documents.client.ts a propósito: son
// dos features distintas y logistica ya depende de vehiculos en cero cosas —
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
 * Sube un documento UNA VEZ y registra una fila de `vehicle_documents` por
 * cada vehículo del embarque, todas apuntando al mismo objeto de Storage
 * (ej. el Bill of Lading, común a todo el contenedor). Mismo flujo que
 * `vehicle-documents.client.ts` (Storage + tabla desde el browser), pero con
 * un insert de N filas en vez de una.
 *
 * Ruta propia `shipments/{shipmentId}/...` en vez de `{vehicleId}/...`: la
 * RLS de `storage.objects` para este bucket no depende de la carpeta (solo
 * de `bucket_id` + `has_permission('logistics.document.write')`, ver
 * README), así que no hay que fingir que el archivo es "de" un vehículo en
 * particular — es del embarque, y varios vehículos apuntan a él.
 *
 * ⚠️ Riesgo conocido, no resuelto acá (ver README): borrar cualquiera de las
 * N filas generadas usa hoy `deleteVehicleDocument` (hard delete), que
 * también borra el objeto de Storage — rompiendo el documento para los
 * demás vehículos que lo comparten. No se expone un botón de borrado para
 * estos documentos desde la UI de embarques; el botón "Eliminar" que ya
 * existe en la ficha de cada vehículo sigue pudiendo hacerlo igual.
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
  const invalid = validateFile(file)
  if (invalid) {
    return { error: invalid }
  }
  if (vehicleIds.length === 0) {
    return { error: 'El embarque no tiene vehículos activos.' }
  }

  const supabase = createClient()
  const path = `shipments/${shipmentId}/${Date.now()}-${file.name}`
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      upsert: false,
      ...(file.type ? { contentType: file.type } : {}),
    })
  if (upErr) {
    return { error: upErr.message }
  }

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
    })),
  )
  if (insErr) {
    // El archivo ya subió pero ninguna fila se creó (p. ej. RLS) — no dejarlo huérfano.
    await supabase.storage.from(BUCKET).remove([path])
    return { error: insErr.message }
  }
  return {}
}
