import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Subida de imágenes a un bucket público, nombradas por HASH DE CONTENIDO.
 *
 * Generaliza lo que `src/features/cotizaciones/lib/catalog-images.ts` hacía
 * solo para el bucket `catalog`, para que el catálogo Oficina use exactamente
 * la misma estrategia sin duplicarla.
 *
 * Content-addressed = dedupe: subir dos veces el mismo archivo reutiliza el
 * mismo objeto. La contrapartida es que **dos registros pueden compartir un
 * objeto**, así que borrar al reemplazar una imagen NUNCA es seguro sin contar
 * antes cuántas filas la referencian todavía (ver `cleanupOrphan*` en las
 * actions de cada catálogo).
 */

/** SHA-256 en hex del contenido del archivo. */
export async function sha256Hex(file: Blob): Promise<string> {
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
 * Sube un archivo a `bucket` nombrándolo `{sha256}.{ext}`. Si el objeto ya
 * existe (mismo contenido) reutiliza su URL sin volver a subir.
 * Devuelve la URL pública y el path del objeto.
 */
export async function uploadImageByHash(
  supabase: SupabaseClient,
  bucket: string,
  file: File,
): Promise<{ url: string; path: string }> {
  const hash = await sha256Hex(file)
  const path = `${hash}.${extFor(file)}`

  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    ...(file.type ? { contentType: file.type } : {}),
    cacheControl: '3600',
    upsert: false,
  })

  // 409 / "already exists": el objeto ya está (dedupe por contenido), no es error.
  if (error && !/exist|duplicate|409/i.test(error.message)) {
    throw new Error(error.message)
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(path)
  return { url: data.publicUrl, path }
}

/**
 * Extrae el path del objeto desde su URL pública, o `null` si la URL no
 * pertenece a `bucket` (una imagen externa de Copart, p. ej., que no hay que
 * tocar nunca).
 */
export function bucketPathFromPublicUrl(
  bucket: string,
  url: string,
): string | null {
  const marker = `/storage/v1/object/public/${bucket}/`
  const i = url.indexOf(marker)
  if (i === -1) {
    return null
  }
  return url.slice(i + marker.length).split('?')[0] || null
}
