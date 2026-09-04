'use client'

import type Konva from 'konva'
import { Ellipse, Rect } from 'react-konva'
import type { ShapeNode } from '../../types'
import {
  baseNodeProps,
  commitTransform,
  SNAP_THRESHOLD,
  toDocPoint,
  toScreenPoint,
  type CanvasNodeProps,
} from './node-shared'

/**
 * Rectángulo o elipse: franjas, realces y los "efectos" (scrims y tintes), que
 * no son más que una forma a sangre con degradado.
 */
export function ShapeCanvasNode(props: CanvasNodeProps<ShapeNode>) {
  const { node, onChange, docSize, onGuideChange } = props

  const onTransformEnd = (e: Konva.KonvaEventObject<Event>) =>
    commitTransform(e.target, node, onChange)

  // Konva expresa el degradado con dos puntos; se derivan del ángulo sobre la
  // caja del nodo. Sin degradado se usa el color plano.
  const paint = node.gradient
    ? (() => {
        const radians = ((node.gradient.angle - 90) * Math.PI) / 180
        const dx = (Math.cos(radians) * node.width) / 2
        const dy = (Math.sin(radians) * node.height) / 2
        return {
          fillLinearGradientStartPoint: {
            x: node.width / 2 - dx,
            y: node.height / 2 - dy,
          },
          fillLinearGradientEndPoint: {
            x: node.width / 2 + dx,
            y: node.height / 2 + dy,
          },
          fillLinearGradientColorStops: [
            0,
            node.gradient.from,
            1,
            node.gradient.to,
          ],
        }
      })()
    : { fill: node.fill }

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
        {...paint}
        // La elipse de Konva se posiciona y arrastra por su CENTRO (a
        // diferencia de `baseNodeProps`, anclado por la esquina como el
        // resto de nodos): acá `pos`/`e.target.x()` ya son ese centro, sin
        // el offset `+width/2`/`+height/2` que sí hace falta en el caso
        // general — mismo motivo por el que este componente ya sobreescribe
        // `x`/`y`/`onDragEnd` en vez de reusar los de `baseNodeProps`.
        dragBoundFunc={function (
          this: Konva.Node,
          pos: Konva.Vector2d,
        ): Konva.Vector2d {
          if (!docSize) {
            return pos
          }
          const stage = this.getStage()
          if (!stage) {
            return pos
          }
          const c = toDocPoint(stage, pos)
          const snapV = Math.abs(c.x - docSize.width / 2) < SNAP_THRESHOLD
          const snapH = Math.abs(c.y - docSize.height / 2) < SNAP_THRESHOLD
          if (snapV) {
            c.x = docSize.width / 2
          }
          if (snapH) {
            c.y = docSize.height / 2
          }
          onGuideChange?.(snapV, snapH)
          return toScreenPoint(stage, c)
        }}
        onDragEnd={(e) => {
          onChange({
            x: Math.round(e.target.x() - node.width / 2),
            y: Math.round(e.target.y() - node.height / 2),
          })
          onGuideChange?.(false, false)
        }}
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
      {...paint}
      cornerRadius={node.cornerRadius}
      onTransformEnd={onTransformEnd}
    />
  )
}
