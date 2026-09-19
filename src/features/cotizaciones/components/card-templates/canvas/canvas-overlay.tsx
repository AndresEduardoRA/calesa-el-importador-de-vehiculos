'use client'

import {
  addressesEqual,
  addressKey,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { MatchedRow } from '@/features/cotizaciones/lib/card-templates/layout'
import { cn } from '@/lib/utils'

export interface OverlayRect {
  address: NodeAddress
  left: number
  top: number
  width: number
  height: number
}

/** Un rectángulo por celda apareada (decisión 1 del plan): la capa nunca
 *  toca la `<table>`, sólo dibuja encima con las medidas que le pasó
 *  `matchLayoutToTable`. */
export function rectsFromMatchedRows(matched: MatchedRow[]): OverlayRect[] {
  const rects: OverlayRect[] = []
  for (const row of matched) {
    for (const cell of row.cells) {
      rects.push({
        address: cell.address,
        left: cell.element.offsetLeft,
        top: cell.element.offsetTop,
        width: cell.element.offsetWidth,
        height: cell.element.offsetHeight,
      })
    }
  }
  return rects
}

/**
 * Hermana de la `<table>`, `position: absolute` (§4.a) — nunca le agrega un
 * atributo o una clase a un `<td>`. Cada rectángulo es un botón invisible
 * salvo cuando está seleccionado o en hover; el anillo de selección usa
 * `--color-copper`/`--color-white` a propósito (tiene que verse sobre
 * cualquier color de la paleta de la tarjeta, que es dato).
 *
 * `data-address-key` (commit 8 de §14): el menú contextual, al abrirse por
 * teclado, necesita el rectángulo de la selección actual para posicionarse
 * — lo busca por acá con `getBoundingClientRect()`, que ya resuelve sola el
 * `transform: scale()` de la escala y el scroll (§4.a), sin repetir esa
 * cuenta a mano.
 */
export function CanvasOverlay({
  rects,
  selection,
  onSelect,
  invalidAddresses,
  onDoubleClick,
  onContextMenu,
}: {
  rects: OverlayRect[]
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
  /** §10 caso 2(a)(c): direcciones marcadas con un contorno rojo — ver
   *  `CardCanvas`. */
  invalidAddresses?: Set<string>
  onDoubleClick?: (address: NodeAddress) => void
  onContextMenu?: (address: NodeAddress, x: number, y: number) => void
}) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {rects.map((rect) => {
        const key = addressKey(rect.address)
        const isSelected = addressesEqual(rect.address, selection)
        const isInvalid = invalidAddresses?.has(key) ?? false
        return (
          <button
            key={key}
            type="button"
            tabIndex={-1}
            data-address-key={key}
            onClick={() => onSelect(rect.address)}
            onDoubleClick={() => onDoubleClick?.(rect.address)}
            onContextMenu={(e) => {
              if (!onContextMenu) {
                return
              }
              e.preventDefault()
              onContextMenu(rect.address, e.clientX, e.clientY)
            }}
            className={cn(
              'pointer-events-auto absolute rounded-[2px]',
              isSelected
                ? 'ring-2 ring-(--color-copper) ring-offset-1 ring-offset-(--color-white)'
                : 'hover:bg-(--color-copper-soft)',
              isInvalid && !isSelected && 'ring-2 ring-(--color-rust-ink)',
            )}
            style={{
              left: rect.left,
              top: rect.top,
              width: rect.width,
              height: rect.height,
            }}
          />
        )
      })}
    </div>
  )
}
