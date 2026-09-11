import type { SupabaseClient } from '@supabase/supabase-js'
import {
  bucketPathFromPublicUrl,
  uploadImageByHash,
} from '@/lib/images/uploads'

/**
 * Estrategia de storage de la portada de guías. Calco de
 * `@/features/catalogo/lib/office-images.ts`: objetos nombrados por hash de
 * contenido (dedupe), sobre la mecánica compartida de `@/lib/images/uploads`.
 *
 * Bucket propio y no `catalog`/`office`: la limpieza de huérfanos cuenta
 * referencias contra UNA tabla (`web_articles`), así que compartir bucket con
 * otro catálogo sería un borrado erróneo esperando a pasar.
 */
export const WEB_ARTICLE_COVER_BUCKET = 'web-articles'

/**
 * Sube un archivo al bucket `web-articles` nombrándolo `{sha256}.{ext}`. Si
 * el objeto ya existe (mismo contenido) reutiliza su URL sin volver a subir.
 */
export function uploadWebArticleCoverByHash(
  supabase: SupabaseClient,
  file: File,
): Promise<{ url: string; path: string }> {
  return uploadImageByHash(supabase, WEB_ARTICLE_COVER_BUCKET, file)
}

/** Extrae el path del objeto en `web-articles` desde su URL pública. */
export function webArticleCoverPathFromPublicUrl(url: string): string | null {
  return bucketPathFromPublicUrl(WEB_ARTICLE_COVER_BUCKET, url)
}
