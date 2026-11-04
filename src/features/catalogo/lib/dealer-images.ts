import type { SupabaseClient } from '@supabase/supabase-js'
import {
  bucketPathFromPublicUrl,
  uploadImageByHash,
} from '@/lib/images/uploads'

/**
 * Estrategia de storage del catálogo dealer. Calco de `office-images.ts`: objetos
 * nombrados por hash de contenido (dedupe) sobre `@/lib/images/uploads`, en un
 * bucket propio (`dealer`) para que el refcount cuente contra UNA tabla.
 */
export const DEALER_BUCKET = 'dealer'

/** Sube un archivo al bucket `dealer` como `{sha256}.{ext}`; si ya existe, reutiliza su URL. */
export function uploadDealerImageByHash(
  supabase: SupabaseClient,
  file: File,
): Promise<{ url: string; path: string }> {
  return uploadImageByHash(supabase, DEALER_BUCKET, file)
}

/** El path del objeto en el bucket `dealer` desde su URL pública, o `null` si la URL es ajena. */
export function dealerPathFromPublicUrl(url: string): string | null {
  return bucketPathFromPublicUrl(DEALER_BUCKET, url)
}
