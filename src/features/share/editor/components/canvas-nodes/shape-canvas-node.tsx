'use client'

import type Konva from 'konva'
import { Ellipse, Rect } from 'react-konva'
import type { ShapeNode } from '../../types'
import {
  baseNodeProps,
  commitTransform,
  type CanvasNodeProps,
} from './node-shared'

/** Rectángulo o elipse de color: fondos, franjas y realces del diseño. */
export function ShapeCanvasNode(props: CanvasNodeProps<ShapeNode>) {
  const { node, onChange } = props

  const onTransformEnd = (e: Konva.KonvaEventObject<Event>) =>
    commitTransform(e.target, node, onChange)

  if (node.shape === 'ellipse') {
    return (
      <Ellipse
        {...baseNodeProps(props)}
        // La elipse de Konva se posiciona por su centro; el documento guarda la
        // esquina superior izquierda como en el resto de nodos, así que se
        // desplaza aquí y se deshace el desplazamiento al confirmar.
        x={node.x + node.width / 2}
        y={node.y + node.height / 2}
        radiusX={node.width / 2}
        radiusY={node.height / 2}
        fill={node.fill}
        onDragEnd={(e) =>
          onChange({
            x: Math.round(e.target.x() - node.width / 2),
            y: Math.round(e.target.y() - node.height / 2),
          })
        }
        onTransformEnd={(e: Konva.KonvaEventObject<Event>) => {
          const target = e.target
          const scaleX = target.scaleX()
          const scaleY = target.scaleY()
          target.scaleX(1)
          target.scaleY(1)
          const width = Math.max(16, Math.round(node.width * scaleX))
          const height = Math.max(16, Math.round(node.height * scaleY))
          onChange({
            x: Math.round(target.x() - width / 2),
            y: Math.round(target.y() - height / 2),
            rotation: Math.round(target.rotation()),
            width,
            height,
          })
        }}
      />
    )
  }

  return (
    <Rect
      {...baseNodeProps(props)}
      width={node.width}
      height={node.height}
      fill={node.fill}
      cornerRadius={node.cornerRadius}
      onTransformEnd={onTransformEnd}
    />
  )
}
