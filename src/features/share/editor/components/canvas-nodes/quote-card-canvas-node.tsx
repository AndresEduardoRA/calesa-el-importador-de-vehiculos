'use client'

import type Konva from 'konva'
import { Group, Image as KonvaImage, Rect, Text } from 'react-konva'
import type { QuoteCardNode } from '../../types'
import {
  baseNodeProps,
  commitTransform,
  type CanvasNodeProps,
} from './node-shared'

/**
 * La tarjeta de cotización dentro del lienzo.
 *
 * La imagen la produce `QuoteCardRasterizer`, que ya eligió USA o China por
 * `import_source`. El nodo no guarda cuál es: si lo guardara, una plantilla
 * hecha con una cotización USA arrastraría esa tarjeta al abrirla con una de
 * China, que es justo el bug que este trabajo cierra.
 */
export function QuoteCardCanvasNode({
  card,
  ...props
}: CanvasNodeProps<QuoteCardNode> & {
  card: { image: HTMLImageElement | null; failed: boolean }
}) {
  const { node, onChange } = props

  return (
    <Group
      {...baseNodeProps(props)}
      onTransformEnd={(e: Konva.KonvaEventObject<Event>) =>
        commitTransform(e.target, node, onChange)
      }
    >
      {card.image ? (
        <KonvaImage
          image={card.image}
          width={node.width}
          height={node.height}
          listening={false}
        />
      ) : (
        <>
          <Rect
            width={node.width}
            height={node.height}
            fill={card.failed ? '#3a1f22' : '#f4f5f7'}
          />
          <Text
            width={node.width}
            height={node.height}
            align="center"
            verticalAlign="middle"
            fontSize={Math.max(14, Math.round(node.width * 0.04))}
            fill={card.failed ? '#f97066' : '#5c6579'}
            text={
              card.failed
                ? 'No se pudo generar la tarjeta'
                : 'Generando tarjeta…'
            }
            listening={false}
          />
        </>
      )}
    </Group>
  )
}
