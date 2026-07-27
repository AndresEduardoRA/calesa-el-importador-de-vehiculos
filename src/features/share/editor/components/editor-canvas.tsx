'use client'

import type Konva from 'konva'
import { Layer, Rect, Stage } from 'react-konva'
import { PhotoCanvasNode } from './canvas-nodes/photo-canvas-node'
import type { EditorDoc } from '../types'

/**
 * El lienzo. Se monta siempre vía `next/dynamic` con `ssr: false` — Konva toca
 * `window` al importarse y reventaría en el render del servidor.
 *
 * El Stage se dibuja escalado (`scale`), pero el documento vive siempre en sus
 * px lógicos: por eso el export puede pedir la resolución completa aunque en
 * pantalla se vea pequeño.
 */
export function EditorCanvas({
  doc,
  scale,
  width,
  height,
  onStageReady,
}: {
  doc: EditorDoc
  scale: number
  width: number
  height: number
  /**
   * Entrega el Stage al padre para exportar. Va como callback ref del propio
   * Stage (no como efecto) para que el padre lo reciba en cuanto monta: el
   * Stage no existe hasta que `scale > 0`, y un efecto con deps estables nunca
   * se volvería a disparar en ese momento.
   */
  onStageReady: (stage: Konva.Stage | null) => void
}) {
  if (scale <= 0) {
    return null
  }

  return (
    <Stage
      ref={onStageReady}
      width={width}
      height={height}
      scaleX={scale}
      scaleY={scale}
    >
      <Layer>
        <Background doc={doc} />
        {doc.nodes.map((node) =>
          node.type === 'photo' ? (
            <PhotoCanvasNode key={node.id} node={node} />
          ) : null,
        )}
      </Layer>
    </Stage>
  )
}

function Background({ doc }: { doc: EditorDoc }) {
  const bg = doc.background
  if (bg.kind === 'gradient') {
    // El ángulo se traduce a los dos puntos que Konva usa para el degradado.
    const radians = ((bg.angle - 90) * Math.PI) / 180
    const halfW = doc.width / 2
    const halfH = doc.height / 2
    const dx = (Math.cos(radians) * doc.width) / 2
    const dy = (Math.sin(radians) * doc.height) / 2
    return (
      <Rect
        width={doc.width}
        height={doc.height}
        fillLinearGradientStartPoint={{ x: halfW - dx, y: halfH - dy }}
        fillLinearGradientEndPoint={{ x: halfW + dx, y: halfH + dy }}
        fillLinearGradientColorStops={[0, bg.from, 1, bg.to]}
      />
    )
  }
  return <Rect width={doc.width} height={doc.height} fill={bg.color} />
}
