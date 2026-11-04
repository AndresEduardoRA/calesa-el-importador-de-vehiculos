import { createClient } from '@/lib/supabase/client'
import { compressImage } from '@/lib/images/compress'
import { uploadDealerImageByHash } from '@/features/catalogo/lib/dealer-images'

/**
 * Comprime y sube una foto nueva al bucket `dealer` y devuelve su URL.
 *
 * Se comprime SIEMPRE antes de subir, con los valores de hoy de `compressImage`
 * (WebP, 1280 px de lado mayor, calidad 0,72: el mismo preset que China y Oficina;
 * no hay uno con nombre). Si el navegador no sabe decodificar el archivo (un HEIC
 * en Chrome de escritorio) `compressImage` lanza con un mensaje legible y nada se
 * sube: el bucket es público y se sirve en un `<img>`, así que un HEIC subido tal
 * cual quedaría como una foto invisible.
 */
export async function uploadNewDealerImage(file: File): Promise<string> {
  const supabase = createClient()
  const compressed = await compressImage(file)
  return (await uploadDealerImageByHash(supabase, compressed)).url
}
