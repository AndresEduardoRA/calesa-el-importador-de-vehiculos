import { createClient } from '@/lib/supabase/client' // tu browser client
import { canvasToBlob, decodeImageFile } from '@/lib/images/compress'

const BUCKET = 'avatars'

/**
 * Avatar: recorte CUADRADO centrado + WebP. Es el único caso del repo que
 * recorta; el resto de las imágenes se escalan conservando el aspecto con
 * `compressImage` de `@/lib/images/compress`, que comparte con esto la
 * decodificación y el encoding.
 */
export async function resizeToWebp(
  file: File,
  size = 512,
  quality = 0.82,
): Promise<Blob> {
  const bitmap = await decodeImageFile(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const sx = (bitmap.width - side) / 2
  const sy = (bitmap.height - side) / 2

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close?.()
    throw new Error('No se pudo procesar la imagen')
  }
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size)
  bitmap.close?.()

  return canvasToBlob(canvas, quality)
}

// Ruta determinística -> upsert sobrescribe, nunca acumula huérfanos
export async function uploadAvatar(
  blob: Blob,
  userId: string,
): Promise<string> {
  const supabase = createClient()
  const path = `${userId}/avatar`
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    upsert: true,
    contentType: 'image/webp',
    cacheControl: '3600',
  })
  if (error) {
    throw error
  }
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return `${data.publicUrl}?v=${Date.now()}`
}
