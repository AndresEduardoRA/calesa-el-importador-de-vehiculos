'use client'

import { useState } from 'react'
import { usePointerGesture } from '@/hooks/use-pointer-gesture'
import { resizeColumn } from '@/features/cotizaciones/lib/card-templates/edit-ops'
import {
  addressesEqual,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type {
  QuoteCardColumn,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { cn } from '@/lib/utils'

interface DragState {
  columnId: string
  startX: number
  deltaPx: number
}

/**
 * Nombres y anchos de columna, alineados al `<colgroup>` (§4.a). El borde
 * entre A y B (§4.f, commit 9 de §14) se arrastra con el mismo
 * `usePointerGesture` que el resto del repo: en vivo, `onPreview` redibuja
 * la tarjeta con `resizeColumn` (la misma función de `+`/`−`) sin gastar un
 * paso de historial; al soltar, `onCommit` despacha ese único delta. La
 * escala de "Ajustar" divide el `clientX` — el borde vive DENTRO del
 * contenedor con `transform: scale()`, así que un mismo movimiento del
 * mouse mueve menos píxeles de tarjeta cuanto más chica esté la escala.
 */
export function ColumnRuler({
  definition,
  columns,
  selection,
  onSelect,
  scale,
  onPreview,
  onCommit,
}: {
  definition: QuoteCardDefinition
  columns: QuoteCardColumn[]
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
  scale: number
  onPreview?: (definition: QuoteCardDefinition | null) => void
  onCommit?: (columnId: string, deltaPx: number) => void
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null)

  const onBorderDown = usePointerGesture<DragState>({
    onStart: (e) => {
      const target = e.currentTarget as HTMLElement
      // Mismo motivo que en `row-gutter.tsx`: `usePointerGesture` hace
      // `preventDefault()` en el pointerdown, que también suprime el foco
      // que el navegador daría por defecto.
      target.focus()
      const columnId = target.dataset.col!
      setDraggingId(columnId)
      return { columnId, startX: e.clientX, deltaPx: 0 }
    },
    onMove: (e, s) => {
      const deltaPx = Math.round((e.clientX - s.startX) / scale)
      onPreview?.(resizeColumn(definition, s.columnId, deltaPx))
      return { ...s, deltaPx }
    },
    onEnd: (s) => {
      setDraggingId(null)
      onPreview?.(null)
      if (s.deltaPx !== 0) {
        onCommit?.(s.columnId, s.deltaPx)
      }
    },
  })

  return (
    <div
      className="flex"
      style={{ width: columns.reduce((s, c) => s + c.width, 0) }}
    >
      {columns.map((column, i) => {
        const address: NodeAddress = { kind: 'column', columnId: column.id }
        const isSelected = addressesEqual(address, selection)
        const isLast = i === columns.length - 1
        return (
          <button
            key={column.id}
            type="button"
            onClick={() => onSelect(address)}
            style={{ width: column.width }}
            className={cn(
              'relative truncate border-r border-(--color-line) px-1.5 py-1 text-left text-[11px]',
              isSelected
                ? 'bg-(--color-copper-soft) font-medium text-(--color-copper-ink)'
                : 'text-(--color-ink-faint) hover:text-(--color-ink)',
            )}
            title={`${column.label} · ${column.width}px`}
          >
            {column.label || column.id}
            <span className="ml-1 text-(--color-ink-faint)">
              {column.width}px
            </span>
            {!isLast && (
              <span
                data-col={column.id}
                role="separator"
                aria-orientation="vertical"
                aria-label={`Ancho de «${column.label || column.id}» — arrastrar para cambiar`}
                tabIndex={-1}
                onPointerDown={onBorderDown}
                onClick={(e) => e.stopPropagation()}
                className={cn(
                  'absolute top-0 -right-1 z-10 h-full w-2.25 cursor-col-resize touch-none',
                  draggingId === column.id && 'bg-(--color-copper)/45',
                )}
              />
            )}
          </button>
        )
      })}
    </div>
  )
}
