import { createClient } from '@/lib/supabase/client'

const BUCKET = 'vehicle-files'

// Mismos límites que el bucket (supabase/migrations/20260731100003_logistics_storage_bucket.sql):
// validar acá antes de subir evita el viaje redondo para un archivo que el
// bucket va a rechazar igual.
const MAX_FILE_BYTES = 20 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
])

/** Valida tipo y tamaño antes de subir. `null` = válido. */
export function validateVehicleDocumentFile(file: File): string | null {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return 'Formato no admitido. Usa PDF, JPG, PNG, WEBP o HEIC.'
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'El archivo supera los 20MB.'
  }
  return null
}

/** Sube el archivo al bucket y registra el documento del vehículo. */
export async function uploadVehicleDocument({
  vehicleId,
  documentTypeId,
  file,
}: {
  vehicleId: string
  documentTypeId: string
  file: File
}): Promise<{ error?: string }> {
  const invalid = validateVehicleDocumentFile(file)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = createClient()
  const path = `${vehicleId}/${Date.now()}-${file.name}`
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
  const { error: insErr } = await supabase.from('vehicle_documents').insert({
    vehicle_id: vehicleId,
    document_type_id: documentTypeId,
    status: 'uploaded',
    storage_path: path,
    filename: file.name,
    mime_type: file.type || null,
    size_bytes: file.size,
    uploaded_by: user?.id ?? null,
  })
  if (insErr) {
    // El archivo ya subió pero la fila falló (p. ej. RLS) — no dejarlo huérfano.
    await supabase.storage.from(BUCKET).remove([path])
    return { error: insErr.message }
  }
  return {}
}

/** Aprueba o rechaza un documento ya subido. */
export async function setVehicleDocumentStatus(
  id: string,
  status: 'approved' | 'rejected',
): Promise<{ error?: string }> {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { error } = await supabase
    .from('vehicle_documents')
    .update({
      status,
      reviewed_by: user?.id ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', id)
  return error ? { error: error.message } : {}
}

/** Borra el objeto del bucket y su fila (hard delete: vehicle_documents no tiene deleted_at). */
export async function deleteVehicleDocument(
  id: string,
  storagePath: string | null,
): Promise<{ error?: string }> {
  const supabase = createClient()
  if (storagePath) {
    await supabase.storage.from(BUCKET).remove([storagePath])
  }
  const { error } = await supabase
    .from('vehicle_documents')
    .delete()
    .eq('id', id)
  return error ? { error: error.message } : {}
}
