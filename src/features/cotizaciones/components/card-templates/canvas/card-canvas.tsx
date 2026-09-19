'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { QuoteCard } from '@/features/cotizaciones/components/quote-card-template'
import {
  layoutOf,
  matchLayoutToTable,
  type MatchedRow,
} from '@/features/cotizaciones/lib/card-templates/layout'
import {
  addressesEqual,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { CanvasOverlay, rectsFromMatchedRows } from './canvas-overlay'
import { ColumnRuler } from './column-ruler'
import { InlineCellEditor } from './inline-cell-editor'
import { RowGutter, type RowRect } from './row-gutter'

export type CanvasScale = 'fit' | 100

/** 28px de barra + 22px de ⠿, como el mockup (`:508`, `:850`). */
const GUTTER_WIDTH = 50
const RULER_HEIGHT = 24

/**
 * El lienzo (docs/rediseno/plantillas-tarjeta-plan.md §4.a): el `QuoteCard`
 * de siempre — mismo componente, mismas props que `card-template-preview.tsx`
 * y que el export — con la capa de selección, la regla de columnas y el
 * gutter de filas montados encima. `git diff --exit-code` sobre
 * `components/quote-card-template/` se mantiene vacío: acá sólo se IMPORTA y
 * se LEE su salida, nunca se lo toca.
 *
 * Escala "Ajustar"/100%: la tarjeta escalada es la MISMA `<table>`; a 100%
 * es píxel a píxel la fuente del PNG. `offsetLeft/Top/Width/Height` no los
 * afecta el `transform: scale`, así que la capa se calcula en coordenadas SIN
 * escalar y se escala junto con la tabla porque comparten el mismo
 * contenedor transformado.
 */
export function CardCanvas({
  definition,
  context,
  logoUrl,
  selection,
  onSelect,
  scale,
  onMeasuredHeight,
  compact = false,
  onDoubleClick,
  onContextMenu,
  writingAddress,
  writingValue,
  onWritingChange,
  onWritingConfirm,
  onWritingCancel,
  onWritingTab,
  onPreviewDefinition,
  onCommitDefinition,
  onResizeColumn,
  announceDrag,
}: {
  definition: QuoteCardDefinition
  context: CardContext
  logoUrl?: string | null
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
  scale: CanvasScale
  onMeasuredHeight?: (height: number) => void
  /** Teléfono (§8, commit 12 de §14): sin regla ni gutter — los dos viven
   *  DENTRO del contenedor escalado y a ~37% quedarían ilegibles/imposibles
   *  de tocar. La tarjeta queda como vista previa (tocar sigue
   *  seleccionando, via `CanvasOverlay`); **Estructura** reemplaza la
   *  navegación de ambos. */
  compact?: boolean
  onDoubleClick?: (address: NodeAddress) => void
  onContextMenu?: (address: NodeAddress, x: number, y: number) => void
  /** Escribir en el lugar (§4.e, commit 8 de §14): controlado desde afuera,
   *  igual que la selección — cada tecla ya mutó la definición real. */
  writingAddress?: NodeAddress | null
  writingValue?: string
  onWritingChange?: (text: string) => void
  onWritingConfirm?: () => void
  onWritingCancel?: () => void
  onWritingTab?: (direction: 'next' | 'previous') => void
  /** Arrastrar (§4.f, commit 9 de §14): `definition` YA es la vista previa
   *  en curso — quien llama la reemplaza por la definición comprometida
   *  (`useState` en `card-templates-admin.tsx`), así que el lienzo no
   *  necesita estado propio de "vista previa": lo que le llegue en
   *  `definition` es lo único que dibuja. */
  onPreviewDefinition?: (definition: QuoteCardDefinition | null) => void
  onCommitDefinition?: (
    definition: QuoteCardDefinition,
    moved: NodeAddress,
  ) => void
  onResizeColumn?: (columnId: string, deltaPx: number) => void
  announceDrag?: (message: string) => void
}) {
  const mesaRef = useRef<HTMLDivElement>(null)
  const tableHostRef = useRef<HTMLDivElement>(null)
  const [matched, setMatched] = useState<MatchedRow[] | null>(null)
  const [mismatch, setMismatch] = useState(false)
  const [rowRects, setRowRects] = useState<RowRect[]>([])
  const [cardHeight, setCardHeight] = useState(0)
  const [fitFactor, setFitFactor] = useState(1)
  const factor = scale === 100 ? 1 : fitFactor
  const gutterWidth = compact ? 0 : GUTTER_WIDTH
  const rulerHeight = compact ? 0 : RULER_HEIGHT

  useLayoutEffect(() => {
    const host = tableHostRef.current
    const table = host?.querySelector('table')
    if (!table) {
      return
    }

    function recompute() {
      const nextLayout = layoutOf(definition, context)
      const result = matchLayoutToTable(nextLayout, table!)
      setMatched(result)
      setMismatch(result === null)
      setCardHeight(table!.offsetHeight)
      onMeasuredHeight?.(table!.offsetHeight)
      setRowRects(
        nextLayout.rows.map((row, i) => {
          const tr = table!.rows[i]
          return {
            address: row.address,
            top: tr?.offsetTop ?? 0,
            height: tr?.offsetHeight ?? 0,
          }
        }),
      )
    }

    recompute()
    // El logo carga async y cambia el alto de su fila (§4.a).
    const observer = new ResizeObserver(recompute)
    observer.observe(table)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `context`/`definition` se comparan por referencia; el ResizeObserver ya recalcula ante cualquier cambio de layout real
  }, [definition, context, logoUrl])

  useLayoutEffect(() => {
    const mesa = mesaRef.current
    if (!mesa || scale !== 'fit') {
      return
    }
    function recomputeFit() {
      const available = mesa!.clientWidth - gutterWidth
      setFitFactor(
        available > 0 ? Math.min(1, available / definition.width) : 1,
      )
    }
    recomputeFit()
    const observer = new ResizeObserver(recomputeFit)
    observer.observe(mesa)
    return () => observer.disconnect()
  }, [scale, definition.width, gutterWidth])

  const rects = matched ? rectsFromMatchedRows(matched) : []
  const totalWidth = gutterWidth + definition.width
  const totalHeight = rulerHeight + cardHeight
  const writingRect = writingAddress
    ? rects.find((r) => addressesEqual(r.address, writingAddress))
    : undefined

  return (
    <div
      ref={mesaRef}
      className="overflow-auto rounded-lg bg-(--color-paper-dim) p-6"
    >
      <div
        style={{
          width: totalWidth * factor,
          height: totalHeight * factor || undefined,
        }}
      >
        <div
          className="relative"
          style={{
            width: totalWidth,
            transform: `scale(${factor})`,
            transformOrigin: 'top left',
          }}
        >
          {!compact && (
            <div style={{ marginLeft: gutterWidth }}>
              <ColumnRuler
                definition={definition}
                columns={definition.columns}
                selection={selection}
                onSelect={onSelect}
                scale={factor}
                {...(onPreviewDefinition
                  ? { onPreview: onPreviewDefinition }
                  : {})}
                {...(onResizeColumn ? { onCommit: onResizeColumn } : {})}
              />
            </div>
          )}
          {!compact && (
            <div
              className="absolute left-0"
              style={{ top: rulerHeight, height: cardHeight }}
            >
              <RowGutter
                definition={definition}
                rows={rowRects}
                selection={selection}
                onSelect={onSelect}
                {...(onContextMenu ? { onContextMenu } : {})}
                {...(onPreviewDefinition ? { onPreviewDefinition } : {})}
                {...(onCommitDefinition ? { onCommitDefinition } : {})}
                {...(announceDrag ? { announce: announceDrag } : {})}
              />
            </div>
          )}
          <div
            ref={tableHostRef}
            className="relative inline-block"
            style={{ marginLeft: gutterWidth, marginTop: rulerHeight }}
          >
            <QuoteCard
              definition={definition}
              context={context}
              logoUrl={logoUrl}
            />
            {matched && (
              <CanvasOverlay
                rects={rects}
                selection={selection}
                onSelect={onSelect}
                {...(onDoubleClick ? { onDoubleClick } : {})}
                {...(onContextMenu ? { onContextMenu } : {})}
              />
            )}
            {writingRect &&
              writingAddress &&
              onWritingChange &&
              onWritingConfirm &&
              onWritingCancel &&
              onWritingTab && (
                <InlineCellEditor
                  definition={definition}
                  address={writingAddress}
                  rect={writingRect}
                  value={writingValue ?? ''}
                  onChange={onWritingChange}
                  onConfirm={onWritingConfirm}
                  onCancel={onWritingCancel}
                  onTab={onWritingTab}
                />
              )}
          </div>
        </div>
      </div>
      {mismatch && (
        <p className="mt-3 max-w-md text-xs text-(--color-rust-ink)">
          No pude ubicar las celdas de esta tarjeta; editala desde el resumen.
        </p>
      )}
    </div>
  )
}
