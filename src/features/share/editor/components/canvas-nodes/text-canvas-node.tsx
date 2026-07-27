'use client'

import type Konva from 'konva'
import { Text } from 'react-konva'
import type { TextNode } from '../../types'
import {
  baseNodeProps,
  MIN_NODE_SIZE,
  type CanvasNodeProps,
} from './node-shared'

/**
 * Una caja de texto libre.
 *
 * El alto no se guarda: Konva lo deriva del contenido y del ancho. Por eso el
 * `Transformer` se trata distinto que en el resto de nodos — `scaleX` cambia el
 * ancho de la caja y `scaleY` el tamaño de la fuente, que es lo que la gente
 * espera al tirar de una esquina.
 */
export function TextCanvasNode(props: CanvasNodeProps<TextNode>) {
  const { node, onChange } = props

  return (
    <Text
      {...baseNodeProps(props)}
      text={node.text}
      width={node.width}
      fontSize={node.fontSize}
      fontFamily={node.fontFamily}
      fontStyle={node.fontStyle}
      fill={node.fill}
      align={node.align}
      lineHeight={node.lineHeight}
      onTransformEnd={(e: Konva.KonvaEventObject<Event>) => {
        const target = e.target
        const scaleX = target.scaleX()
        const scaleY = target.scaleY()
        target.scaleX(1)
        target.scaleY(1)
        onChange({
          x: Math.round(target.x()),
          y: Math.round(target.y()),
          rotation: Math.round(target.rotation()),
          width: Math.max(MIN_NODE_SIZE, Math.round(node.width * scaleX)),
          fontSize: Math.max(8, Math.round(node.fontSize * scaleY)),
        })
      }}
    />
  )
}
