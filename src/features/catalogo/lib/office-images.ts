import type { SupabaseClient } from '@supabase/supabase-js'
import {
  bucketPathFromPublicUrl,
  uploadImageByHash,
} from '@/lib/images/uploads'

/**
 * Estrategia de storage del catálogo Oficina. Calco de
 * `src/features/cotizaciones/lib/catalog-images.ts`: mismos objetos nombrados
 * por hash de contenido (dedupe), sobre la mecánica compartida de
 * `@/lib/images/uploads`.
 *
 * Bucket propio y no un prefijo dentro de `catalog`: la limpieza de huérfanos
 * cuenta referencias contra UNA tabla, así que dos catálogos en un mismo bucket
 * sería un borrado erróneo esperando a pasar (ver la migración
 * `20260820120000_office_vehicles.sql`, sección 4).
 */
export const OFFICE_BUCKET = 'office'

/**
 * Sube un archivo al bucket `office` nombrándolo `{sha256}.{ext}`. Si el objeto
 * ya existe (mismo contenido) reutiliza su URL sin volver a subir (dedupe).
 */
export function uploadOfficeImageByHash(
  supabase: SupabaseClient,
  file: File,
): Promise<{ url: string; path: string }> {
  return uploadImageByHash(supabase, OFFICE_BUCKET, file)
}

/** Extrae el path del objeto en el bucket `office` desde su URL pública. */
export function officePathFromPublicUrl(url: string): string | null {
  return bucketPathFromPublicUrl(OFFICE_BUCKET, url)
}
