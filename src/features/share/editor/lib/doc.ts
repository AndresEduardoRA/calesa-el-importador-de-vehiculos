import { ART_FORMATS } from '../../constants'
import type { ArtFormat } from '../../types'
import {
  EDITOR_DOC_VERSION,
  type EditorDoc,
  type EditorNode,
  type EditorQuote,
  type PhotoNode,
  type QuoteCardNode,
  type ShapeNode,
  type TextNode,
} from '../types'

/** Formato por defecto al abrir el editor (story 9:16). */
export const DEFAULT_FORMAT: ArtFormat = ART_FORMATS[0]!

/** El logo de la marca, same-origin: no pasa por el proxy de imágenes. */
export const LOGO_SRC = '/img/logo-text.png'

export function formatByKey(key: ArtFormat['key']): ArtFormat {
  return ART_FORMATS.find((f) => f.key === key) ?? DEFAULT_FORMAT
}

/** Id de nodo estable y único dentro del documento. */
export function nodeId(): string {
  return `n_${Math.random().toString(36).slice(2, 10)}`
}

// ── Fábricas de nodos ────────────────────────────────────────────────────────
//
// Todas colocan el nodo centrado en el lienzo: al añadir algo el usuario lo ve
// sin tener que buscarlo.

function centered(doc: EditorDoc, width: number, height: number) {
  return {
    x: Math.round((doc.width - width) / 2),
    y: Math.round((doc.height - height) / 2),
    rotation: 0,
    opacity: 1,
  }
}

export function createTextNode(
  doc: EditorDoc,
  text = 'Escribe aquí',
): TextNode {
  const width = Math.round(doc.width * 0.8)
  const fontSize = Math.round(doc.width * 0.06)
  return {
    id: nodeId(),
    type: 'text',
    ...centered(doc, width, fontSize * 1.4),
    text,
    width,
    fontSize,
    fontFamily: 'Arial',
    fill: '#ffffff',
    align: 'left',
    fontStyle: 'bold',
    lineHeight: 1.2,
  }
}

export function createPhotoNode(doc: EditorDoc, src: string): PhotoNode {
  const width = Math.round(doc.width * 0.7)
  const height = Math.round(width * 0.75)
  return {
    id: nodeId(),
    type: 'photo',
    ...centered(doc, width, height),
    src,
    width,
    height,
    fit: 'cover',
    cornerRadius: 0,
  }
}

/**
 * Texto atado a la fecha de subasta. `text` se guarda ya resuelto; `auction`
 * solo recuerda con qué zona/fecha se generó para poder regenerarlo.
 */
export function createAuctionTextNode(
  doc: EditorDoc,
  text: string,
  zone: string,
): TextNode {
  const width = Math.round(doc.width * 0.8)
  const fontSize = Math.round(doc.width * 0.035)
  return {
    id: nodeId(),
    type: 'text',
    ...centered(doc, width, fontSize * 1.4),
    text,
    width,
    fontSize,
    fontFamily: 'Arial',
    fill: '#ffb020',
    align: 'left',
    fontStyle: 'bold',
    lineHeight: 1.2,
    auction: { zone, endAtOverride: null },
  }
}

/**
 * La tarjeta de cotización. `aspect` viene del PNG ya rasterizado para que el
 * nodo nazca con la proporción real y no haya que reajustarlo a mano.
 */
export function createQuoteCardNode(
  doc: EditorDoc,
  aspect: number,
): QuoteCardNode {
  const width = Math.round(doc.width * 0.9)
  const height = Math.round(width / (aspect > 0 ? aspect : 1.6))
  return {
    id: nodeId(),
    type: 'quote-card',
    ...centered(doc, width, height),
    width,
    height,
  }
}

export function createLogoNode(doc: EditorDoc): EditorNode {
  const width = Math.round(doc.width * 0.4)
  const height = Math.round(width * 0.3)
  return {
    id: nodeId(),
    type: 'logo',
    ...centered(doc, width, height),
    width,
    height,
  }
}

export function createShapeNode(
  doc: EditorDoc,
  shape: ShapeNode['shape'] = 'rect',
): ShapeNode {
  const width = Math.round(doc.width * 0.5)
  const height = Math.round(doc.width * 0.25)
  return {
    id: nodeId(),
    type: 'shape',
    ...centered(doc, width, height),
    shape,
    width,
    height,
    fill: '#465fff',
    cornerRadius: 0,
  }
}

// ── Capas ────────────────────────────────────────────────────────────────────
//
// El orden del array ES el orden de pintado: el índice 0 va al fondo. "Subir"
// una capa la acerca al frente, o sea la mueve hacia el FINAL del array.

export type LayerMove = 'front' | 'back' | 'up' | 'down'

export function reorderNodes(
  nodes: EditorNode[],
  id: string,
  move: LayerMove,
): EditorNode[] {
  const from = nodes.findIndex((n) => n.id === id)
  if (from === -1) {
    return nodes
  }
  const to =
    move === 'front'
      ? nodes.length - 1
      : move === 'back'
        ? 0
        : move === 'up'
          ? Math.min(nodes.length - 1, from + 1)
          : Math.max(0, from - 1)
  if (to === from) {
    return nodes
  }
  const next = [...nodes]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}

// ── Documento ────────────────────────────────────────────────────────────────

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

/**
 * Cambia el formato del lienzo reescalando todo proporcionalmente.
 *
 * Posiciones y tamaños escalan por eje, pero los valores que deben mantener la
 * proporción visual (fuente, radio de esquina) usan el factor menor: si no, al
 * pasar de story a horizontal el texto se estiraría de ancho.
 */
export function reformatDoc(doc: EditorDoc, format: ArtFormat): EditorDoc {
  if (format.width === doc.width && format.height === doc.height) {
    return doc
  }
  const sx = format.width / doc.width
  const sy = format.height / doc.height
  const uniform = Math.min(sx, sy)

  return {
    ...doc,
    format: format.key,
    width: format.width,
    height: format.height,
    nodes: doc.nodes.map((node): EditorNode => {
      // La posición es común a todos; el resto depende del tipo porque el texto
      // no guarda alto (Konva lo deriva del contenido).
      const pos = {
        x: Math.round(node.x * sx),
        y: Math.round(node.y * sy),
        width: Math.round(node.width * sx),
      }

      switch (node.type) {
        case 'text':
          return {
            ...node,
            ...pos,
            fontSize: Math.max(8, Math.round(node.fontSize * uniform)),
          }
        case 'photo':
        case 'shape':
          return {
            ...node,
            ...pos,
            height: Math.round(node.height * sy),
            cornerRadius: Math.round(node.cornerRadius * uniform),
          }
        case 'logo':
        case 'quote-card':
          return { ...node, ...pos, height: Math.round(node.height * sy) }
      }
    }),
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
