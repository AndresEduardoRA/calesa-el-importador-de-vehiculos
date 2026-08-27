import { createClient } from '@/lib/supabase/client'

const BUCKET = 'catalog-files'
const SIGNED_URL_TTL_SECONDS = 60 * 60

// Duplicado a propósito de logistica/queries/common-document-upload.client.ts:
// vehicle_documents (logística) y catalog_vehicle_files (venta) van en
// direcciones opuestas de dependencia entre features — catalogo no importa de
// logistica para esto, igual que vehicle-documents.client.ts ya duplica estas
// mismas constantes en vez de importarlas de ahí (ver CLAUDE.md, "Dirección de
// dependencia entre features").
const MAX_FILE_BYTES = 20 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
])

export interface CatalogVehicleFileWithUrl {
  id: string
  filename: string
  mimeType: string
  sizeBytes: number
  createdAt: string
  storagePath: string
  signedUrl: string | null
}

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
 * Ficha técnica de un vehículo del catálogo China, ya con su signed URL de
 * descarga (1 h). Fetch on-demand desde el drawer (RLS bajo la sesión del
 * browser) — la tab solo se monta cuando el usuario la abre.
 */
export async function fetchCatalogVehicleFiles(
  catalogVehicleId: string,
): Promise<CatalogVehicleFileWithUrl[]> {
  const supabase = createClient()
  const { data: rows } = await supabase
    .from('catalog_vehicle_files')
    .select('id, storage_path, filename, mime_type, size_bytes, created_at')
    .eq('catalog_vehicle_id', catalogVehicleId)
    .order('created_at', { ascending: false })

  return Promise.all(
    (rows ?? []).map(async (f) => {
      const { data: signed } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(f.storage_path, SIGNED_URL_TTL_SECONDS)
      return {
        id: f.id,
        filename: f.filename,
        mimeType: f.mime_type,
        sizeBytes: f.size_bytes,
        createdAt: f.created_at,
        storagePath: f.storage_path,
        signedUrl: signed?.signedUrl ?? null,
      }
    }),
  )
}

/** Valida, sube el archivo al bucket y registra la fila. Rollback si falla el insert. */
export async function uploadCatalogVehicleFile({
  catalogVehicleId,
  file,
}: {
  catalogVehicleId: string
  file: File
}): Promise<{ error?: string }> {
  const invalid = validateFile(file)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = createClient()
  const path = `${catalogVehicleId}/${Date.now()}-${file.name}`
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      upsert: false,
      contentType: file.type,
    })
  if (upErr) {
    return { error: upErr.message }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { error: insErr } = await supabase
    .from('catalog_vehicle_files')
    .insert({
      catalog_vehicle_id: catalogVehicleId,
      storage_path: path,
      filename: file.name,
      mime_type: file.type,
      size_bytes: file.size,
      uploaded_by: user?.id ?? null,
    })
  if (insErr) {
    // El archivo ya subió pero ninguna fila se creó (p. ej. RLS) — no dejarlo huérfano.
    await supabase.storage.from(BUCKET).remove([path])
    return { error: insErr.message }
  }
  return {}
}

/** Borra el objeto del bucket y su fila. Sin refcount: cada fila es dueña exclusiva de su objeto. */
export async function deleteCatalogVehicleFile(
  id: string,
  storagePath: string,
): Promise<{ error?: string }> {
  const supabase = createClient()
  await supabase.storage.from(BUCKET).remove([storagePath])
  const { error } = await supabase
    .from('catalog_vehicle_files')
    .delete()
    .eq('id', id)
  return error ? { error: error.message } : {}
}
