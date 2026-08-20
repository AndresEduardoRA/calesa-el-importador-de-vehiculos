import type { SupabaseClient } from '@supabase/supabase-js'
import {
  bucketPathFromPublicUrl,
  uploadImageByHash,
} from '@/lib/images/uploads'

/**
 * Estrategia de storage para imágenes SUBIDAS por el usuario al catálogo China.
 * Los objetos se nombran por hash de contenido (content-addressed) para
 * deduplicar: subir dos veces el mismo archivo reutiliza el mismo objeto.
 * Copart queda exento (esas imágenes son URLs externas, nunca al bucket).
 *
 * La mecánica vive en `@/lib/images/uploads`, compartida con el catálogo
 * Oficina (bucket `office`). Acá solo queda fijado el bucket.
 */
export const CATALOG_BUCKET = 'catalog'

/**
 * Sube un archivo al bucket `catalog` nombrándolo `{sha256}.{ext}`. Si el objeto
 * ya existe (mismo contenido) reutiliza su URL sin volver a subir (dedupe).
 * Devuelve la URL pública y el path del objeto.
 */
export function uploadCatalogImageByHash(
  supabase: SupabaseClient,
  file: File,
): Promise<{ url: string; path: string }> {
  return uploadImageByHash(supabase, CATALOG_BUCKET, file)
}

/** Extrae el path del objeto en el bucket `catalog` desde su URL pública. */
export function catalogPathFromPublicUrl(url: string): string | null {
  return bucketPathFromPublicUrl(CATALOG_BUCKET, url)
}
