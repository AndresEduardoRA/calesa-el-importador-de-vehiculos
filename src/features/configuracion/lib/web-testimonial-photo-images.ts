import type { SupabaseClient } from '@supabase/supabase-js'
import {
  bucketPathFromPublicUrl,
  uploadImageByHash,
} from '@/lib/images/uploads'

/**
 * Estrategia de storage de la foto de testimonios. Calco de
 * `@/features/configuracion/lib/web-article-cover-images.ts`: objetos
 * nombrados por hash de contenido (dedupe), sobre la mecánica compartida de
 * `@/lib/images/uploads`.
 *
 * Bucket propio (`web-testimonials`), sin policy de lectura pública — son
 * caras de clientes reales, no material de catálogo (ver la migración que lo
 * crea). La URL pública de un objeto conocido igual sirve la imagen: el flag
 * `public` del bucket habilita esa ruta puntual de descarga sin necesidad de
 * una policy de `select`.
 */
export const WEB_TESTIMONIAL_PHOTO_BUCKET = 'web-testimonials'

/**
 * Sube un archivo al bucket `web-testimonials` nombrándolo `{sha256}.{ext}`.
 * Si el objeto ya existe (mismo contenido) reutiliza su URL sin volver a
 * subir.
 */
export function uploadWebTestimonialPhotoByHash(
  supabase: SupabaseClient,
  file: File,
): Promise<{ url: string; path: string }> {
  return uploadImageByHash(supabase, WEB_TESTIMONIAL_PHOTO_BUCKET, file)
}

/** Extrae el path del objeto en `web-testimonials` desde su URL pública. */
export function webTestimonialPhotoPathFromPublicUrl(
  url: string,
): string | null {
  return bucketPathFromPublicUrl(WEB_TESTIMONIAL_PHOTO_BUCKET, url)
}
