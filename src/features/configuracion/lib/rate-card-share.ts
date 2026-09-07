/** Secuenciador simple: al pedir un id nuevo, los anteriores dejan de ser
 * vigentes. La vista Compartir lo usa para descartar la respuesta de
 * `buildRateCardPng` de un toggle viejo si llega después que la del actual. */
export function createLatestRequestGuard() {
  let current = 0
  return {
    start(): number {
      current += 1
      return current
    },
    isCurrent(id: number): boolean {
      return id === current
    },
  }
}

export type ClipboardCopyResult =
  { ok: true } | { ok: false; reason: 'unsupported' | 'failed' }

export interface ClipboardCopyDeps {
  isSupported: () => boolean
  writeImage: (blob: Blob) => Promise<void>
}

const DEFAULT_CLIPBOARD_DEPS: ClipboardCopyDeps = {
  isSupported: () => typeof ClipboardItem !== 'undefined',
  writeImage: (blob) =>
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]),
}

export const COPY_UNSUPPORTED_MESSAGE =
  'Tu navegador no soporta copiar imágenes. Usá "Descargar PNG".'
export const COPY_FAILED_MESSAGE =
  'No se pudo copiar la imagen. Usá "Descargar PNG".'

/** Nunca lanza: distingue "no soportado" (sin `ClipboardItem`) de "falló el
 * permiso/la escritura" para que la vista muestre el mensaje correcto sin
 * romperse — Safari y los contextos no seguros caen en el segundo caso. */
export async function copyBlobToClipboard(
  blob: Blob,
  deps: ClipboardCopyDeps = DEFAULT_CLIPBOARD_DEPS,
): Promise<ClipboardCopyResult> {
  if (!deps.isSupported()) {
    return { ok: false, reason: 'unsupported' }
  }
  try {
    await deps.writeImage(blob)
    return { ok: true }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}
