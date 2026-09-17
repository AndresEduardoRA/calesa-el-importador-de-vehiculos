import { createClient } from '@/lib/supabase/client'
import { compressImage, decodeImageFile } from '@/lib/images/compress'
import { uploadWebArticleCoverByHash } from '@/features/configuracion/lib/web-article-cover-images'

/**
 * Subida de imágenes de guías desde el browser: portada (`article-form.tsx`)
 * e imágenes intercaladas en el cuerpo (`article-body-editor.tsx`) — mismo
 * bucket, mismo límite, mismo dueño (ver `docs/DECISIONES.md`, 2026-09-15).
 *
 * Las dos comparten el mismo patrón de "commit diferido": el archivo no toca
 * Storage hasta que se confirma el formulario, así que cancelar no deja
 * nada en el bucket y no hace falta TTL. La portada comprime recién al
 * subir (`uploadNewWebArticleCover`); el cuerpo comprime también recién al
 * subir (`resolveWebArticleBodyImages`, llamada al guardar) — lo único que
 * pasa antes, al insertar, es leer el ancho/alto del archivo ORIGINAL
 * (`readWebArticleImageDimensions`) para que el `<img>` los lleve puestos:
 * como `compressImage` escala preservando la relación de aspecto, esas
 * dimensiones (aunque no sean las del archivo final ya comprimido) reservan
 * el mismo espacio en pantalla — evita el CLS sin tener que comprimir dos
 * veces la misma imagen.
 */

/** Límite del bucket `web-articles` (ver la migración que lo crea). */
export const MAX_WEB_ARTICLE_IMAGE_BYTES = 5 * 1024 * 1024

/**
 * `null` si el archivo es una imagen válida; si no, el mensaje a mostrar.
 *
 * Solo rechaza cuando el navegador informa un MIME no-imagen con certeza. Un
 * HEIC de iPhone sin asociación de MIME en el SO (típico en Chrome/Windows
 * sin el codec pack) llega con `file.type === ''` — dejarlo pasar acá es lo
 * que permite que `compressImage`/`decodeImageFile` dé su mensaje específico
 * de HEIC en vez de este genérico, o peor, que el archivo se descarte
 * silencioso antes de llegar a comprimir.
 */
export function validateWebArticleImageFile(file: File): string | null {
  if (file.type && !file.type.startsWith('image/')) {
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
  if (compressed.size > MAX_WEB_ARTICLE_IMAGE_BYTES) {
    throw new Error(
      'La imagen pesa demasiado incluso comprimida. Probá con otra.',
    )
  }
  const supabase = createClient()
  return (await uploadWebArticleCoverByHash(supabase, compressed)).url
}

/**
 * Ancho/alto del archivo tal cual se eligió, SIN comprimir — sirve para que
 * `article-body-editor.tsx` los escriba en el `<img>` al insertar, sin
 * esperar a la subida (que ocurre recién al guardar). Mismo error legible
 * que `compressImage` si el navegador no puede decodificarlo (típicamente
 * HEIC de iPhone en Chrome/Firefox de escritorio).
 */
export async function readWebArticleImageDimensions(
  file: File,
): Promise<{ width: number; height: number }> {
  const bitmap = await decodeImageFile(file)
  const { width, height } = bitmap
  bitmap.close?.()
  return { width, height }
}

/** `<img ... src="blob:...">` — el mismo patrón que arma el editor al insertar. */
const BLOB_IMG_SRC = /<img[^>]+src="(blob:[^"]+)"/g

/**
 * Sube al guardar todas las imágenes del cuerpo que siguen como `blob:`
 * (commit diferido, igual que la portada) y devuelve el HTML con esos `src`
 * reescritos a la URL pública real.
 *
 * `pendingFiles` es el `Map<blobUrl, File>` que fue llenando el editor a
 * medida que se insertaban imágenes (botón, archivo pegado del portapapeles,
 * o el `data:` de un pegado de Word) — los archivos ahí son los ORIGINALES,
 * sin comprimir; acá se comprimen (mismo criterio y mismo límite que la
 * portada) y se suben.
 *
 * Si un `blob:` del HTML no tiene archivo en el mapa (no debería pasar:
 * sería un bug del editor, no una entrada de usuario), falla fuerte en vez
 * de dejar que el sanitizador del servidor la descarte en silencio por
 * esquema no permitido — el dueño necesita saber que esa imagen no se subió,
 * no perderla sin aviso.
 */
export async function resolveWebArticleBodyImages(
  html: string,
  pendingFiles: Map<string, File>,
): Promise<string> {
  const blobUrls = [
    ...new Set(
      [...html.matchAll(BLOB_IMG_SRC)]
        .map((m) => m[1])
        .filter((blobUrl): blobUrl is string => blobUrl != null),
    ),
  ]
  if (blobUrls.length === 0) {
    return html
  }

  const supabase = createClient()
  let resolved = html
  for (const blobUrl of blobUrls) {
    const file = pendingFiles.get(blobUrl)
    if (!file) {
      throw new Error(
        'Una imagen del cuerpo quedó sin subir: sacala y volvé a insertarla antes de guardar.',
      )
    }
    const compressed = await compressImage(file)
    if (compressed.size > MAX_WEB_ARTICLE_IMAGE_BYTES) {
      throw new Error(
        'Una imagen del cuerpo pesa demasiado incluso comprimida. Probá con otra.',
      )
    }
    const { url } = await uploadWebArticleCoverByHash(supabase, compressed)
    resolved = resolved.split(blobUrl).join(url)
  }
  return resolved
}
