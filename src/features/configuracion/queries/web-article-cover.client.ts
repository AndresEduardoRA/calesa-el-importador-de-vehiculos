import { createClient } from '@/lib/supabase/client'
import { compressImage } from '@/lib/images/compress'
import { uploadWebArticleCoverByHash } from '@/features/configuracion/lib/web-article-cover-images'

/** Límite del bucket `web-articles` (ver la migración que lo crea). */
export const MAX_COVER_FILE_BYTES = 5 * 1024 * 1024

/** `null` si el archivo es válido para portada; si no, el mensaje a mostrar. */
export function validateWebArticleCoverFile(file: File): string | null {
  if (!file.type.startsWith('image/')) {
    return 'El archivo debe ser una imagen.'
  }
  return null
}

/**
 * Comprime y sube la portada de una guía; devuelve la URL pública final.
 * Si la imagen comprimida igual supera el límite del bucket (caso raro: una
 * imagen que no comprime bien), falla con un mensaje legible en vez de dejar
 * que Storage devuelva un error genérico.
 */
export async function uploadNewWebArticleCover(file: File): Promise<string> {
  const compressed = await compressImage(file)
  if (compressed.size > MAX_COVER_FILE_BYTES) {
    throw new Error(
      'La imagen pesa demasiado incluso comprimida. Probá con otra.',
    )
  }
  const supabase = createClient()
  return (await uploadWebArticleCoverByHash(supabase, compressed)).url
}
