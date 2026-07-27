'use client'

import type Konva from 'konva'
import { Group, Image as KonvaImage, Rect, Text } from 'react-konva'
import { useCanvasImage } from '../../hooks/use-canvas-image'
import { fitImage } from '../../lib/fit-image'
import type { PhotoNode } from '../../types'
import {
  baseNodeProps,
  commitTransform,
  type CanvasNodeProps,
} from './node-shared'

/**
 * Una foto (del vehículo o el logo) en el lienzo.
 *
 * La imagen llega ya proxeada por `useCanvasImage`, que es lo que evita que el
 * canvas quede "tainted" y el export entero se caiga.
 *
 * El `Rect` de fondo no es decorativo: define la caja del nodo para el
 * `Transformer` y da superficie de arrastre en `contain`, donde la imagen no
 * llena todo el marco.
 */
export function PhotoCanvasNode(props: CanvasNodeProps<PhotoNode>) {
  const { node, onChange } = props
  const { image, failed } = useCanvasImage(node.src)

  const box = image
    ? fitImage(
        image.naturalWidth,
        image.naturalHeight,
        node.width,
        node.height,
        node.fit,
      )
    : null

  return (
    <Group
      {...baseNodeProps(props)}
      clipX={0}
      clipY={0}
      clipWidth={node.width}
      clipHeight={node.height}
      onTransformEnd={(e: Konva.KonvaEventObject<Event>) =>
        commitTransform(e.target, node, onChange)
      }
    >
      <Rect
        width={node.width}
        height={node.height}
        fill={failed ? '#3a1f22' : '#11151c'}
        cornerRadius={node.cornerRadius}
      />

      {image && box ? (
        <KonvaImage
          image={image}
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          {...(box.crop ? { crop: box.crop } : {})}
          cornerRadius={node.cornerRadius}
          listening={false}
        />
      ) : (
        <Text
          width={node.width}
          height={node.height}
          align="center"
          verticalAlign="middle"
          fontSize={Math.max(16, Math.round(node.width * 0.06))}
          fill={failed ? '#f97066' : '#5c6579'}
          text={failed ? 'No se pudo cargar la foto' : 'Cargando…'}
          listening={false}
        />
      )}
    </Group>
  )
}
