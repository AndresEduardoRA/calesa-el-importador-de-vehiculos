'use client'

import type Konva from 'konva'
import { Group, Image as KonvaImage, Rect } from 'react-konva'
import { useCanvasImage } from '../../hooks/use-canvas-image'
import { fitImage } from '../../lib/fit-image'
import { LOGO_SRC } from '../../lib/doc'
import type { LogoNode } from '../../types'
import {
  baseNodeProps,
  commitTransform,
  type CanvasNodeProps,
} from './node-shared'

/**
 * El logo de la marca. Siempre `contain`: un logo recortado no es un logo.
 *
 * Su `src` no se guarda en el documento — es un asset de la app, no contenido
 * del usuario, así que una plantilla vieja seguirá usando el logo vigente.
 */
export function LogoCanvasNode(props: CanvasNodeProps<LogoNode>) {
  const { node, onChange } = props
  const { image } = useCanvasImage(LOGO_SRC)

  const box = image
    ? fitImage(
        image.naturalWidth,
        image.naturalHeight,
        node.width,
        node.height,
        'contain',
      )
    : null

  return (
    <Group
      {...baseNodeProps(props)}
      onTransformEnd={(e: Konva.KonvaEventObject<Event>) =>
        commitTransform(e.target, node, onChange)
      }
    >
      {/*
        Define la caja para el Transformer y da superficie de arrastre. El fill
        transparente es necesario, no cosmético: Konva no incluye en el hit-test
        una forma sin `fill`, y sin él el logo solo se podría arrastrar desde los
        píxeles opacos de la imagen.
      */}
      <Rect width={node.width} height={node.height} fill="rgba(0,0,0,0)" />

      {image && box && (
        <KonvaImage
          image={image}
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          listening={false}
        />
      )}
    </Group>
  )
}
