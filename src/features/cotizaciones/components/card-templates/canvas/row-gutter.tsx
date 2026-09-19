'use client'

import {
  addressesEqual,
  addressKey,
  parentAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import { cn } from '@/lib/utils'

export interface RowRect {
  address: NodeAddress
  top: number
  height: number
}

interface BlockSegment {
  block: NodeAddress
  top: number
  height: number
  rows: RowRect[]
}

function segmentByBlock(rows: RowRect[]): BlockSegment[] {
  const segments: BlockSegment[] = []
  for (const row of rows) {
    const block = parentAddress(row.address)
    if (!block) {
      continue
    }
    const last = segments[segments.length - 1]
    if (last && addressesEqual(last.block, block)) {
      last.height = row.top + row.height - last.top
      last.rows.push(row)
      continue
    }
    segments.push({ block, top: row.top, height: row.height, rows: [row] })
  }
  return segments
}

/**
 * A la izquierda de la tarjeta (§4.a): una barra por bloque (encabezado,
 * cada grupo, totales, pie) y un marcador por fila dentro de ese bloque. Sin
 * arrastre — eso llega en un commit aparte (§4.f); acá cada marcador
 * selecciona su fila o su bloque.
 */
export function RowGutter({
  rows,
  selection,
  onSelect,
  onContextMenu,
}: {
  rows: RowRect[]
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
  onContextMenu?: (address: NodeAddress, x: number, y: number) => void
}) {
  const segments = segmentByBlock(rows)

  return (
    <div className="relative w-[28px] shrink-0">
      {segments.map((segment) => (
        <div key={addressKey(segment.block)}>
          <button
            type="button"
            data-address-key={addressKey(segment.block)}
            onClick={() => onSelect(segment.block)}
            onContextMenu={(e) => {
              if (!onContextMenu) {
                return
              }
              e.preventDefault()
              onContextMenu(segment.block, e.clientX, e.clientY)
            }}
            title="Seleccionar bloque"
            className={cn(
              'absolute left-0 w-1.5 rounded-full',
              addressesEqual(segment.block, selection)
                ? 'bg-(--color-copper)'
                : 'bg-(--color-line-strong) hover:bg-(--color-copper)',
            )}
            style={{ top: segment.top, height: segment.height }}
          />
          {segment.rows.map((row) => (
            <button
              key={addressKey(row.address)}
              type="button"
              data-address-key={addressKey(row.address)}
              onClick={() => onSelect(row.address)}
              onContextMenu={(e) => {
                if (!onContextMenu) {
                  return
                }
                e.preventDefault()
                onContextMenu(row.address, e.clientX, e.clientY)
              }}
              title="Seleccionar fila"
              className={cn(
                'absolute left-3 h-4 w-4 rounded-full border text-[8px]',
                addressesEqual(row.address, selection)
                  ? 'border-(--color-copper) bg-(--color-copper-soft)'
                  : 'border-(--color-line) bg-(--color-surface) hover:border-(--color-copper)',
              )}
              style={{ top: row.top + row.height / 2 - 8 }}
            >
              ⠿
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}
