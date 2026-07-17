/**
 * Fuente única de verdad para las 5 columnas de imágenes del vehículo
 * (`image_url`..`image_url_5`). Toda lectura (columnas → lista ordenada) y
 * escritura (lista ordenada → columnas) pasa por aquí, de modo que la lógica de
 * "5 slots fijos, el primero es la principal" viva en un solo lugar.
 *
 * Módulo isomórfico y puro: lo consumen componentes cliente, páginas server y
 * server actions, así que no lleva 'use client' ni 'use server'.
 */

/** Columnas de imágenes en la tabla `vehicles`, en orden (índice 0 = principal). */
export const IMAGE_URL_COLUMNS = [
  'image_url',
  'image_url_2',
  'image_url_3',
  'image_url_4',
  'image_url_5',
] as const

export type ImageUrlColumn = (typeof IMAGE_URL_COLUMNS)[number]

/** Cantidad máxima de imágenes soportadas (número de slots fijos). */
export const MAX_VEHICLE_IMAGES = IMAGE_URL_COLUMNS.length

type VehicleImageColumns = Partial<Record<ImageUrlColumn, string | null>>

/** URLs de imagen no vacías de un vehículo, en orden de columna. */
export function vehicleImageUrls(v: VehicleImageColumns): string[] {
  return IMAGE_URL_COLUMNS.map((col) => v[col]).filter(
    (u): u is string => typeof u === 'string' && u.trim() !== '',
  )
}

/** Mapea una lista ordenada de URLs a las 5 columnas fijas (huecos → null). */
export function imagesToColumns(
  urls: string[],
): Record<ImageUrlColumn, string | null> {
  return {
    image_url: urls[0] ?? null,
    image_url_2: urls[1] ?? null,
    image_url_3: urls[2] ?? null,
    image_url_4: urls[3] ?? null,
    image_url_5: urls[4] ?? null,
  }
}
