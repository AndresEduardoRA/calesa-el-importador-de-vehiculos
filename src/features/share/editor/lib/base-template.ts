import { buildAuctionText } from './auction-text'
import { createDoc, DEFAULT_FORMAT, nodeId, reformatDoc } from './doc'
import type { ArtFormat } from '../../types'
import type { EditorDoc, EditorNode, EditorQuote } from '../types'

/**
 * Diseño base con el que abre el editor. Nuevo, hecho desde cero — no es el
 * arte social viejo portado.
 *
 * Se construye siempre sobre el formato story y luego se reescala al formato
 * pedido: así las proporciones se definen una sola vez, en el lienzo más alto,
 * y `reformatDoc` hace el resto.
 *
 * Es un punto de partida, no una plantilla cerrada: cada nodo es editable y
 * borrable, y `createBlankDoc` deja el lienzo vacío para empezar de cero.
 */
export function createBaseTemplate(
  quote: EditorQuote,
  format: ArtFormat = DEFAULT_FORMAT,
): EditorDoc {
  const base = createDoc(quote, DEFAULT_FORMAT)
  const { width: W, height: H } = DEFAULT_FORMAT
  const side = Math.round(W * 0.07)
  const nodes: EditorNode[] = [...base.nodes]

  // Degradado inferior: da contraste al texto sobre cualquier foto.
  nodes.push({
    id: nodeId(),
    type: 'shape',
    shape: 'rect',
    x: 0,
    y: Math.round(H * 0.45),
    width: W,
    height: Math.round(H * 0.55),
    rotation: 0,
    opacity: 1,
    fill: 'rgba(13,17,23,0)',
    gradient: {
      from: 'rgba(13,17,23,0)',
      to: 'rgba(13,17,23,0.96)',
      angle: 180,
    },
    cornerRadius: 0,
  })

  // Nombre del vehículo.
  nodes.push({
    id: nodeId(),
    type: 'text',
    text: (quote.vehicleName ?? quote.title).toUpperCase(),
    x: side,
    y: Math.round(H * 0.68),
    width: W - side * 2,
    rotation: 0,
    opacity: 1,
    fontSize: Math.round(W * 0.075),
    fontFamily: 'Arial',
    fill: '#ffffff',
    align: 'left',
    fontStyle: 'bold',
    lineHeight: 1.1,
  })

  // Año, si lo hay.
  if (quote.year) {
    nodes.push({
      id: nodeId(),
      type: 'text',
      text: String(quote.year),
      x: side,
      y: Math.round(H * 0.64),
      width: W - side * 2,
      rotation: 0,
      opacity: 0.85,
      fontSize: Math.round(W * 0.038),
      fontFamily: 'Arial',
      fill: '#ffb020',
      align: 'left',
      fontStyle: 'bold',
      lineHeight: 1.2,
    })
  }

  // Fecha de subasta, ya resuelta en hora de Bolivia.
  nodes.push({
    id: nodeId(),
    type: 'text',
    text: buildAuctionText(quote, 'bolivia', null),
    x: side,
    y: Math.round(H * 0.79),
    width: W - side * 2,
    rotation: 0,
    opacity: 1,
    fontSize: Math.round(W * 0.032),
    fontFamily: 'Arial',
    fill: '#ffb020',
    align: 'left',
    fontStyle: 'bold',
    lineHeight: 1.2,
    auction: { zone: 'bolivia', endAtOverride: null },
  })

  // Logo abajo a la izquierda.
  nodes.push({
    id: nodeId(),
    type: 'logo',
    x: side,
    y: Math.round(H * 0.87),
    width: Math.round(W * 0.34),
    height: Math.round(W * 0.1),
    rotation: 0,
    opacity: 1,
  })

  return reformatDoc({ ...base, nodes }, format)
}

/** Lienzo vacío: mismo formato y fondo, sin ningún elemento. */
export function createBlankDoc(
  quote: EditorQuote,
  format: ArtFormat = DEFAULT_FORMAT,
): EditorDoc {
  return { ...createDoc(quote, format), nodes: [] }
}
