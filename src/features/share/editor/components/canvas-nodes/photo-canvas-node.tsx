'use client'

import { Group, Image as KonvaImage, Rect, Text } from 'react-konva'
import { useCanvasImage } from '../../hooks/use-canvas-image'
import { fitImage } from '../../lib/fit-image'
import type { PhotoNode } from '../../types'

/**
 * Una foto del vehículo en el lienzo.
 *
 * La imagen llega ya proxeada por `useCanvasImage`, que es lo que evita que el
 * canvas quede "tainted" y el export entero se caiga.
 */
export function PhotoCanvasNode({ node }: { node: PhotoNode }) {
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
      x={node.x}
      y={node.y}
      rotation={node.rotation}
      opacity={node.opacity}
      clipX={0}
      clipY={0}
      clipWidth={node.width}
      clipHeight={node.height}
    >
      {image && box ? (
        <KonvaImage
          image={image}
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          {...(box.crop ? { crop: box.crop } : {})}
          cornerRadius={node.cornerRadius}
        />
      ) : (
        // Placeholder mientras carga, o marcador si la foto no se pudo traer.
        <>
          <Rect
            width={node.width}
            height={node.height}
            fill={failed ? '#3a1f22' : '#1b2029'}
            cornerRadius={node.cornerRadius}
          />
          <Text
            width={node.width}
            height={node.height}
            align="center"
            verticalAlign="middle"
            fontSize={Math.max(16, Math.round(node.width * 0.03))}
            fill={failed ? '#f97066' : '#5c6579'}
            text={failed ? 'No se pudo cargar la foto' : 'Cargando…'}
          />
        </>
      )}
    </Group>
  )
}
