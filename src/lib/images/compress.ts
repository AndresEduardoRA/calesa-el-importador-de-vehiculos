/**
 * Compresión de imágenes en el navegador, sin dependencias.
 *
 * Usa `createImageBitmap` + `canvas.toBlob()`, que es lo que ya hacía
 * `src/lib/supabase/avatar.ts` desde siempre. No se añadió
 * `browser-image-compression` a propósito: pesa ~40 KB y su valor es hacer
 * binary-search de calidad para acertar un target en MB; para "que se vea
 * decente y pese poco" un solo paso de canvas alcanza y ya está probado en
 * producción con los avatares.
 *
 * Prioriza TAMAÑO sobre resolución: 1280 px de lado mayor y calidad 0.72 dejan
 * una foto de celular de 4-8 MB en ~100-180 KB, que se ve bien a pantalla
 * completa y en WhatsApp.
 */

/** Lado mayor objetivo, en px. Lo que no llega no se agranda. */
export const IMAGE_MAX_SIDE = 1280

/** Calidad de WebP (0-1). */
export const IMAGE_QUALITY = 0.72

export interface CompressImageOptions {
  maxSide?: number
  quality?: number
}

/**
 * Decodifica el archivo a un `ImageBitmap`.
 *
 * Lanza con mensaje legible si el navegador no sabe decodificarlo. El caso real
 * es **HEIC en Chrome/Firefox de escritorio**: `createImageBitmap` no lo
 * soporta (en Safari/iOS sí, porque decodifica el sistema). Fallar acá es
 * deliberado y mejor que subir el original: los buckets de imágenes son
 * públicos y se sirven en un `<img>`, así que un HEIC subido tal cual quedaría
 * como una foto invisible en el catálogo.
 */
export async function decodeImageFile(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch {
    throw new Error(
      'No se pudo procesar la imagen. Si es un HEIC de iPhone, conviértela a JPG o PNG antes de subirla.',
    )
  }
}

/**
 * Codifica un canvas a WebP.
 *
 * Si el navegador no soporta WebP en `toBlob`, el estándar manda caer a PNG
 * silenciosamente — por eso el llamador debe mirar `blob.type` y no asumir la
 * extensión (ver `extensionForType`).
 */
export function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error('No se pudo procesar la imagen')),
      'image/webp',
      quality,
    ),
  )
}

/** Extensión que corresponde al MIME real del blob producido. */
export function extensionForType(type: string): string {
  const sub = type.split('/').pop()?.toLowerCase()
  return sub && /^[a-z0-9]{1,5}$/.test(sub) ? sub : 'webp'
}

/** Reemplaza la extensión del nombre original por la que toque. */
function renameWithExtension(name: string, ext: string): string {
  const base = name.replace(/\.[^./\\]*$/, '') || 'imagen'
  return `${base}.${ext}`
}

/**
 * Comprime una imagen escalándola para que su lado mayor no supere `maxSide`,
 * conservando la relación de aspecto (no recorta: para el recorte cuadrado del
 * avatar está `resizeToWebp` en `@/lib/supabase/avatar`).
 *
 * Re-codifica **siempre**, aunque la imagen ya sea más chica que `maxSide`: un
 * PNG de 800 px puede pesar 3 MB y pasar a 60 KB en WebP.
 */
export async function compressImage(
  file: File,
  opts: CompressImageOptions = {},
): Promise<File> {
  const maxSide = opts.maxSide ?? IMAGE_MAX_SIDE
  const quality = opts.quality ?? IMAGE_QUALITY

  const bitmap = await decodeImageFile(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close?.()
    throw new Error('No se pudo procesar la imagen')
  }

  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()

  const blob = await canvasToBlob(canvas, quality)
  const name = renameWithExtension(file.name, extensionForType(blob.type))
  return new File([blob], name, { type: blob.type })
}
