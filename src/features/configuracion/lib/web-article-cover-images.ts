import type { SupabaseClient } from '@supabase/supabase-js'
import {
  bucketPathFromPublicUrl,
  uploadImageByHash,
} from '@/lib/images/uploads'

/**
 * Estrategia de storage de las imágenes de guías — portada (`cover_url`) Y
 * las intercaladas en el cuerpo (`body_html`, ver `article-body-editor.tsx`).
 * Mismo bucket para las dos: mismo dueño, misma audiencia, mismo ciclo de
 * vida (ver `docs/DECISIONES.md`, 2026-09-15). Calco de
 * `@/features/catalogo/lib/office-images.ts`: objetos nombrados por hash de
 * contenido (dedupe), sobre la mecánica compartida de `@/lib/images/uploads`.
 *
 * Bucket propio y no `catalog`/`office`: la limpieza de huérfanos cuenta
 * referencias contra UNA tabla (`web_articles`) — pero **dos columnas**
 * (`cover_url` y `body_html`), porque con nombrado por hash la portada de una
 * guía puede ser exactamente el mismo objeto que una imagen intercalada en
 * el cuerpo de otra. Compartir el bucket con otro catálogo, o contar solo
 * una de las dos columnas, es un borrado erróneo esperando a pasar — ver
 * `cleanupOrphanWebArticleObjects` en `actions/web-articles-actions.ts`.
 */
export const WEB_ARTICLE_COVER_BUCKET = 'web-articles'

/**
 * Sube un archivo al bucket `web-articles` nombrándolo `{sha256}.{ext}`. Si
 * el objeto ya existe (mismo contenido) reutiliza su URL sin volver a subir.
 * Sirve tanto para la portada como para una imagen intercalada en el cuerpo
 * — el nombre quedó del primer uso (portada), pero la operación es la misma.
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
