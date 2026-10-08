import { createClient } from '@/lib/supabase/client'
import { checkCanWriteVehicleDocuments } from '@/features/vehiculos/actions/actions'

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

/**
 * Sube el archivo al bucket y registra el documento del vehículo. Devuelve el
 * `documentId` de la fila nueva: el id lo elige el cliente (no hay `.select()`
 * tras el insert, que fallaría contra la RLS de lectura de quien puede escribir
 * pero no leer y haría borrar un objeto cuya fila sí quedó) y lo usa quien
 * necesita vincular el documento a otra cosa, como una nota del vehículo.
 */
export async function uploadVehicleDocument({
  vehicleId,
  documentTypeId,
  file,
  isClientVisible = false,
}: {
  vehicleId: string
  documentTypeId: string
  file: File
  /** Arranca en `false` siempre: nadie lo prende por defecto. */
  isClientVisible?: boolean
}): Promise<{ error?: string; documentId?: string }> {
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
  const documentId = crypto.randomUUID()
  const { error: insErr } = await supabase.from('vehicle_documents').insert({
    id: documentId,
    vehicle_id: vehicleId,
    document_type_id: documentTypeId,
    status: 'uploaded',
    storage_path: path,
    filename: file.name,
    mime_type: file.type || null,
    size_bytes: file.size,
    uploaded_by: user?.id ?? null,
    is_client_visible: isClientVisible,
  })
  if (insErr) {
    // El archivo ya subió pero la fila falló (p. ej. RLS) — no dejarlo huérfano.
    await supabase.storage.from(BUCKET).remove([path])
    return { error: insErr.message }
  }
  return { documentId }
}

/** Aprueba o rechaza un documento ya subido. `notes` es el motivo de rechazo. */
export async function setVehicleDocumentStatus(
  id: string,
  status: 'approved' | 'rejected',
  notes?: string,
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
      ...(notes != null ? { notes } : {}),
    })
    .eq('id', id)
  return error ? { error: error.message } : {}
}

/**
 * Marca (o desmarca) un documento como visible para el cliente en el portal.
 *
 * A diferencia de `vehicle_states`/`vehicle_follow_ups`, acá `!data` tras el
 * `.select()` es ambiguo: la policy de UPDATE exige
 * `has_permission('logistics.document.write')` y la de SELECT exige
 * `has_permission('logistics.read.all') OR can_access_vehicle_logistics(vehicle_id)`
 * — son predicados independientes, y Postgres filtra el `RETURNING` de un
 * UPDATE por la policy de SELECT. Un rol con `document.write` pero sin
 * ninguno de los dos caminos de lectura escribiría la fila igual, y el
 * `.select()` la devolvería vacía de todos modos — indistinguible de un
 * UPDATE bloqueado. Con los roles de hoy no pasa (owner/admin siempre tienen
 * ambos permisos juntos), pero nada en el esquema lo garantiza para un rol
 * custom futuro, así que se desambigua con `checkCanWriteVehicleDocuments()`
 * (server action que pasa por `getEffectivePermissions()`, el único gate de
 * permisos permitido — no se llama a `has_permission()` directo acá, el lint
 * lo prohíbe fuera de `@/features/auth/lib/permissions`).
 */
export async function setVehicleDocumentClientVisible(
  id: string,
  visible: boolean,
): Promise<{ error?: string }> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('vehicle_documents')
    .update({ is_client_visible: visible })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) {
    return { error: error.message }
  }
  if (data) {
    return {}
  }

  const canWrite = await checkCanWriteVehicleDocuments()
  if (canWrite) {
    return {
      error:
        'El cambio se guardó, pero no se pudo confirmar por un problema de permisos de lectura. Recargá la página.',
    }
  }
  return {
    error: 'No tenés permiso para modificar la visibilidad de este documento.',
  }
}

/**
 * Borrado **suave** del documento. El objeto de Storage NO se toca, a
 * propósito (ver 20260801120001_logistics_documents_soft_delete.sql):
 *
 *  · Un "documento común" de embarque se sube una vez y genera N filas
 *    apuntando al MISMO `storage_path`. Borrar el objeto desde la ficha de un
 *    vehículo destruiría el archivo para los otros N-1.
 *  · Un documento aprobado que habilitó una transición es la evidencia de esa
 *    transición; `vehicle_state_history` la sigue afirmando aunque la fila se
 *    borre.
 *
 * Limpiar objetos huérfanos (los que ya no referencia ninguna fila viva) es
 * una tarea de mantenimiento aparte, no del flujo de borrado del usuario.
 */
export async function deleteVehicleDocument(
  id: string,
): Promise<{ error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.rpc('delete_vehicle_document', {
    p_document_id: id,
  })
  return error ? { error: error.message } : {}
}
