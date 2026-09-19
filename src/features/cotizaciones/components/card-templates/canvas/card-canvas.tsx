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
  addressKey,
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
  invalidAddresses,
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
  onOverflowChange,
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
  /** §10 caso 2(a)(c): direcciones cuyo `<td>` la capa marca con un contorno
   *  rojo — el mismo elemento sigue siendo clicable, sólo cambia el borde
   *  (ver `dangling-span:`/`orphan-item-cell:` en `editor-diagnostics.ts`). */
  invalidAddresses?: Set<string>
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
  /** §10 caso 5: cuánto se pasa cada celda de su `<td>` (`scrollWidth -
   *  clientWidth`, en px de la tarjeta SIN escalar) — quien llama la usa
   *  para el inspector de la celda seleccionada; la capa la usa para el
   *  distintivo «↔ +N px». */
  onOverflowChange?: (overflow: Map<string, number>) => void
}) {
  const mesaRef = useRef<HTMLDivElement>(null)
  const tableHostRef = useRef<HTMLDivElement>(null)
  const [matched, setMatched] = useState<MatchedRow[] | null>(null)
  const [mismatch, setMismatch] = useState(false)
  const [rowRects, setRowRects] = useState<RowRect[]>([])
  const [overflow, setOverflow] = useState<Map<string, number>>(new Map())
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

      // §10 caso 5: `scrollWidth > clientWidth` es el mismo texto que
      // desborda en el PNG (con `wrap: false`, `style.ts:172-177`, se sale
      // del `<td>` y se pisa con la vecina) — medido después de que el
      // renderer ya dibujó, sobre el `<td>` real, no una estimación.
      const nextOverflow = new Map<string, number>()
      if (result) {
        for (const row of result) {
          for (const cell of row.cells) {
            const over = cell.element.scrollWidth - cell.element.clientWidth
            if (over > 1) {
              nextOverflow.set(addressKey(cell.address), over)
            }
          }
        }
      }
      setOverflow(nextOverflow)
      onOverflowChange?.(nextOverflow)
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

  // §10 caso 2(d): la selección puede quedar fuera de la vista (la tarjeta
  // escalada o desplazada en su mesa con scroll) — cada cambio la trae de
  // vuelta, sin saltar si ya está a la vista (`block/inline: 'nearest'`).
  // `card` (Resumen) no tiene un rectángulo propio en la capa — ahí se
  // repone el scroll de la mesa a `(0,0)`: sin este `else`, cambiar de
  // versión (que también cambia `compact`/el ancho de la tarjeta) podía
  // dejar el `scrollTop` viejo apuntando a un alto que ya no existe, con la
  // tarjeta entera empujada fuera de la vista (§10 caso 6, hallazgo de la
  // verificación a mano).
  useLayoutEffect(() => {
    const mesa = mesaRef.current
    if (!mesa) {
      return
    }
    const el = mesa.querySelector(
      `[data-address-key="${addressKey(selection)}"]`,
    )
    if (el) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    } else {
      mesa.scrollTo({ top: 0, left: 0 })
    }
  }, [selection])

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
                {...(invalidAddresses ? { invalidAddresses } : {})}
                {...(onDoubleClick ? { onDoubleClick } : {})}
                {...(onContextMenu ? { onContextMenu } : {})}
              />
            )}
            {overflow.size > 0 && (
              <div className="pointer-events-none absolute inset-0" aria-hidden>
                {rects
                  .filter((r) => overflow.has(addressKey(r.address)))
                  .map((r) => (
                    <span
                      key={addressKey(r.address)}
                      className="badge absolute border-(--color-rust-ink)/40 bg-red-50 text-[10px] text-(--color-rust-ink) dark:bg-red-500/15"
                      style={{
                        left: r.left + r.width,
                        top: r.top,
                        transform: 'translate(-100%, -100%)',
                      }}
                    >
                      ↔ +{overflow.get(addressKey(r.address))} px
                    </span>
                  ))}
              </div>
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
