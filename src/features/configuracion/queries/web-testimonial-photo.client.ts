import { createClient } from '@/lib/supabase/client'
import { compressImage } from '@/lib/images/compress'
import { uploadWebTestimonialPhotoByHash } from '@/features/configuracion/lib/web-testimonial-photo-images'

/** Límite del bucket `web-testimonials` (ver la migración que lo crea). */
export const MAX_TESTIMONIAL_PHOTO_BYTES = 5 * 1024 * 1024

/**
 * `null` si el archivo es válido para foto; si no, el mensaje a mostrar.
 *
 * Solo rechaza cuando el navegador informa un MIME no-imagen con certeza —
 * ver el mismo criterio en `validateWebArticleImageFile`, para que un HEIC
 * sin MIME asociado llegue a `compressImage` y dé su mensaje específico.
 */
export function validateWebTestimonialPhotoFile(file: File): string | null {
  if (file.type && !file.type.startsWith('image/')) {
    return 'El archivo debe ser una imagen.'
  }
  return null
}

/**
 * Comprime y sube la foto de un testimonio; devuelve la URL pública final.
 * Si la imagen comprimida igual supera el límite del bucket, falla con un
 * mensaje legible en vez de dejar que Storage devuelva un error genérico.
 */
export async function uploadNewWebTestimonialPhoto(
  file: File,
): Promise<string> {
  const compressed = await compressImage(file)
  if (compressed.size > MAX_TESTIMONIAL_PHOTO_BYTES) {
    throw new Error(
      'La imagen pesa demasiado incluso comprimida. Probá con otra.',
    )
  }
  const supabase = createClient()
  return (await uploadWebTestimonialPhotoByHash(supabase, compressed)).url
}
