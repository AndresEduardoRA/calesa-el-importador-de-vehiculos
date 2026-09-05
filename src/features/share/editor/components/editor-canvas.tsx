'use client'

import { useEffect, useRef, useState } from 'react'
import type Konva from 'konva'
import { Layer, Line, Rect, Stage, Transformer } from 'react-konva'
import {
  LogoCanvasNode,
  PhotoCanvasNode,
  ShapeCanvasNode,
  TextCanvasNode,
  MIN_NODE_SIZE,
} from './canvas-nodes'
import { QuoteCardCanvasNode } from './canvas-nodes/quote-card-canvas-node'
import type { EditorDoc, NodePatch } from '../types'

/**
 * Nombre de la capa que contiene solo el `Transformer`. El export la oculta
 * antes de rasterizar para que las manijas de selección no queden horneadas en
 * el PNG.
 */
export const UI_LAYER_NAME = 'ui-layer'

/**
 * El lienzo. Se monta siempre vía `next/dynamic` con `ssr: false` — Konva toca
 * `window` al importarse y reventaría en el render del servidor.
 *
 * El Stage mide siempre el contenedor (no el doc): `scale`/`x`/`y` los arma
 * `share-editor.tsx` combinando su cámara (fit o zoom manual + pan) con el
 * tamaño del contenedor — este componente solo los aplica. El documento vive
 * siempre en sus px lógicos; el export (`renderPng` en `share-editor.tsx`)
 * resetea el Stage a identidad antes de rasterizar, así que no depende de
 * `scale`/`x`/`y` para salir a resolución completa.
 */
export function EditorCanvas({
  doc,
  scale,
  x,
  y,
  width,
  height,
  selectedId,
  card,
  panMode,
  onSelect,
  onChangeNode,
  onStageReady,
  onWheel,
  onDragStart,
  onDragEnd,
}: {
  doc: EditorDoc
  scale: number
  /** Posición del Stage en px de pantalla (centrado + pan; ver `share-editor.tsx`). */
  x: number
  y: number
  width: number
  height: number
  selectedId: string | null
  /** La tarjeta de cotización ya rasterizada (la produce QuoteCardRasterizer). */
  card: { image: HTMLImageElement | null; failed: boolean }
  /** Herramienta "mano" activa: paneo en vez de seleccionar/arrastrar nodos. */
  panMode: boolean
  onSelect: (id: string | null) => void
  onChangeNode: (id: string, patch: NodePatch) => void
  /**
   * Entrega el Stage al padre para exportar. Va como callback ref del propio
   * Stage (no como efecto) para que el padre lo reciba en cuanto monta: el
   * Stage no existe hasta que el contenedor se mida, y un efecto con deps
   * estables nunca se volvería a disparar en ese momento.
   */
  onStageReady: (stage: Konva.Stage | null) => void
  onWheel: (e: Konva.KonvaEventObject<WheelEvent>) => void
  onDragStart: (e: Konva.KonvaEventObject<DragEvent>) => void
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void
}) {
  const transformerRef = useRef<Konva.Transformer>(null)

  // Guías de snap al centro, transitorias mientras se arrastra un nodo — no
  // suben a `share-editor.tsx` porque no son estado del documento ni de
  // selección. Dos booleans separados, no un objeto `{v,h}`: así
  // `setGuideV`/`setGuideH` no vuelven a renderizar cuando el valor no
  // cambió (bail-out de React sobre `Object.is`), que sí importa porque
  // `dragBoundFunc` puede llamar a `onGuideChange` en cada tick del arrastre
  // — un objeto nuevo en cada llamada perdería ese bail-out aunque los
  // valores no cambien.
  const [guideV, setGuideV] = useState(false)
  const [guideH, setGuideH] = useState(false)

  // El Transformer se engancha por id en vez de con un ref por nodo: así el
  // lienzo no tiene que mantener un mapa de refs que se desincroniza al
  // reordenar capas o borrar nodos. Nunca tiene más de un nodo — si en el
  // futuro esto suma selección múltiple, ojo: `Transformer._proxyDrag` puede
  // arrastrar los demás nodos de la selección sin mirar su `draggable`, así
  // que un nodo `locked` podría dejar de estar protegido del arrastre.
  useEffect(() => {
    const transformer = transformerRef.current
    if (!transformer) {
      return
    }
    const stage = transformer.getStage()
    const target = selectedId ? stage?.findOne(`#${selectedId}`) : null
    transformer.nodes(target ? [target] : [])
    transformer.getLayer()?.batchDraw()
  }, [selectedId, doc])

  // El Stage mide siempre el contenedor crudo (fit o manual, ver
  // `share-editor.tsx`): el guard es sobre ese tamaño, no sobre `scale` —
  // `scale` en modo manual es `zoom`, que nunca es 0.
  if (width <= 0 || height <= 0) {
    return null
  }

  return (
    <Stage
      ref={onStageReady}
      x={x}
      y={y}
      width={width}
      height={height}
      scaleX={scale}
      scaleY={scale}
      draggable={panMode}
      onWheel={onWheel}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      // Pulsar el fondo deselecciona; pulsar un nodo lo selecciona (cada nodo
      // para la propagación con su propio handler). `onSelect` ya llega
      // anulado desde `share-editor.tsx` mientras `panMode` está activo, así
      // que paneando nunca se selecciona ni se deselecciona nada.
      onMouseDown={(e) => {
        if (e.target === e.target.getStage()) {
          onSelect(null)
        }
      }}
      onTouchStart={(e) => {
        if (e.target === e.target.getStage()) {
          onSelect(null)
        }
      }}
    >
      <Layer>
        <Background doc={doc} onSelect={onSelect} />
        {doc.nodes.map((node) => {
          // Oculta: no se dibuja (ni sus manijas de selección), pero sigue
          // seleccionable desde `LayersPanel` para editar X/Y/W/H aunque no
          // se vea. Único punto donde el lienzo lee `node.hidden`.
          if (node.hidden) {
            return null
          }
          // `key` va suelto y no dentro del spread: React 19 avisa si se
          // esparce un objeto de props que la contiene.
          const shared = {
            isSelected: node.id === selectedId,
            panMode,
            docSize: { width: doc.width, height: doc.height },
            onGuideChange: (v: boolean, h: boolean) => {
              setGuideV(v)
              setGuideH(h)
            },
            onSelect: () => onSelect(node.id),
            onChange: (patch: NodePatch) => onChangeNode(node.id, patch),
          }
          switch (node.type) {
            case 'photo':
              return <PhotoCanvasNode key={node.id} {...shared} node={node} />
            case 'text':
              return <TextCanvasNode key={node.id} {...shared} node={node} />
            case 'logo':
              return <LogoCanvasNode key={node.id} {...shared} node={node} />
            case 'shape':
              return <ShapeCanvasNode key={node.id} {...shared} node={node} />
            case 'quote-card':
              return (
                <QuoteCardCanvasNode
                  key={node.id}
                  {...shared}
                  node={node}
                  card={card}
                />
              )
          }
        })}
      </Layer>

      <Layer name={UI_LAYER_NAME}>
        <Transformer
          ref={transformerRef}
          rotateEnabled
          ignoreStroke
          // Evita que se pueda colapsar un nodo a cero y perderlo de vista.
          boundBoxFunc={(oldBox, newBox) =>
            newBox.width < MIN_NODE_SIZE || newBox.height < MIN_NODE_SIZE
              ? oldBox
              : newBox
          }
        />
        {/*
          Guías de snap: en la misma capa que el Transformer, ya oculta antes
          de `toDataURL()` — nunca pueden colarse en un PNG exportado.
          `strokeWidth={1/scale}` para verse ~1px de pantalla sea cual sea el
          zoom actual.
        */}
        {guideV && (
          <Line
            points={[doc.width / 2, 0, doc.width / 2, doc.height]}
            stroke="#ee46bc"
            strokeWidth={1 / scale}
            listening={false}
          />
        )}
        {guideH && (
          <Line
            points={[0, doc.height / 2, doc.width, doc.height / 2]}
            stroke="#ee46bc"
            strokeWidth={1 / scale}
            listening={false}
          />
        )}
      </Layer>
    </Stage>
  )
}

function Background({
  doc,
  onSelect,
}: {
  doc: EditorDoc
  onSelect: (id: string | null) => void
}) {
  // El fondo cubre todo el lienzo, así que es él quien recibe la mayoría de los
  // clics "en vacío": deselecciona igual que pulsar fuera del Stage.
  const deselect = () => onSelect(null)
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
        onMouseDown={deselect}
        onTouchStart={deselect}
      />
    )
  }

  return (
    <Rect
      width={doc.width}
      height={doc.height}
      fill={bg.color}
      onMouseDown={deselect}
      onTouchStart={deselect}
    />
  )
}
