import { ART_FORMATS } from '../../constants'
import type { ArtFormat } from '../../types'
import {
  EDITOR_DOC_VERSION,
  type EditorDoc,
  type EditorNode,
  type EditorQuote,
} from '../types'

/** Formato por defecto al abrir el editor (story 9:16). */
export const DEFAULT_FORMAT: ArtFormat = ART_FORMATS[0]!

export function formatByKey(key: ArtFormat['key']): ArtFormat {
  return ART_FORMATS.find((f) => f.key === key) ?? DEFAULT_FORMAT
}

/** Id de nodo estable y único dentro del documento. */
export function nodeId(): string {
  return `n_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Documento inicial: fondo + la primera foto del vehículo a sangre.
 *
 * El diseño base completo (textos, logo, tarjeta) llega en F3; aquí solo hace
 * falta lo justo para probar el camino de CORS de punta a punta.
 */
export function createDoc(
  quote: EditorQuote,
  format = DEFAULT_FORMAT,
): EditorDoc {
  const nodes: EditorNode[] = []
  const photo = quote.photos[0]

  if (photo) {
    nodes.push({
      id: nodeId(),
      type: 'photo',
      src: photo,
      x: 0,
      y: 0,
      width: format.width,
      height: format.height,
      rotation: 0,
      opacity: 1,
      fit: 'cover',
      cornerRadius: 0,
    })
  }

  return {
    version: EDITOR_DOC_VERSION,
    format: format.key,
    width: format.width,
    height: format.height,
    background: { kind: 'solid', color: '#0d1117' },
    nodes,
  }
}

/** Serializa el documento para guardarlo (hoy: portapapeles; mañana: BD). */
export function serializeDoc(doc: EditorDoc): string {
  return JSON.stringify(doc)
}

/**
 * Reconstruye un documento desde su JSON. Devuelve `null` si el texto no es un
 * documento válido, para que el llamador pueda avisar en vez de romper.
 *
 * La validación es de forma, no exhaustiva: el JSON lo produce esta misma app.
 */
export function parseDoc(raw: string): EditorDoc | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const doc = value as Partial<EditorDoc>
  if (
    doc.version !== EDITOR_DOC_VERSION ||
    typeof doc.width !== 'number' ||
    typeof doc.height !== 'number' ||
    !Array.isArray(doc.nodes) ||
    typeof doc.background !== 'object' ||
    doc.background === null
  ) {
    return null
  }
  return doc as EditorDoc
}
