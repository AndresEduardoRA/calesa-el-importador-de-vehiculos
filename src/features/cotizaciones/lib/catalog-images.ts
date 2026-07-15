import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Estrategia de storage para imágenes SUBIDAS por el usuario al catálogo.
 * Los objetos se nombran por hash de contenido (content-addressed) para
 * deduplicar: subir dos veces el mismo archivo reutiliza el mismo objeto.
 * Copart queda exento (esas imágenes son URLs externas, nunca al bucket).
 */
export const CATALOG_BUCKET = 'catalog'

/** SHA-256 en hex del contenido del archivo. */
export async function sha256Hex(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buf)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function extFor(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase()
  if (fromName && /^[a-z0-9]{1,5}$/.test(fromName)) {
    return fromName
  }
  const fromType = file.type.split('/').pop()?.toLowerCase()
  return fromType && /^[a-z0-9]{1,5}$/.test(fromType) ? fromType : 'jpg'
}

/**
 * Sube un archivo al bucket `catalog` nombrándolo `{sha256}.{ext}`. Si el objeto
 * ya existe (mismo contenido) reutiliza su URL sin volver a subir (dedupe).
 * Devuelve la URL pública y el path del objeto.
 */
export async function uploadCatalogImageByHash(
  supabase: SupabaseClient,
  file: File,
): Promise<{ url: string; path: string }> {
  const hash = await sha256Hex(file)
  const path = `${hash}.${extFor(file)}`

  const { error } = await supabase.storage
    .from(CATALOG_BUCKET)
    .upload(path, file, {
      ...(file.type ? { contentType: file.type } : {}),
      cacheControl: '3600',
      upsert: false,
    })

  // 409 / "already exists": el objeto ya está (dedupe por contenido), no es error.
  if (error && !/exist|duplicate|409/i.test(error.message)) {
    throw new Error(error.message)
  }

  const { data } = supabase.storage.from(CATALOG_BUCKET).getPublicUrl(path)
  return { url: data.publicUrl, path }
}

/** Extrae el path del objeto en el bucket `catalog` desde su URL pública. */
export function catalogPathFromPublicUrl(url: string): string | null {
  const marker = `/storage/v1/object/public/${CATALOG_BUCKET}/`
  const i = url.indexOf(marker)
  if (i === -1) {
    return null
  }
  return url.slice(i + marker.length).split('?')[0] || null
}
