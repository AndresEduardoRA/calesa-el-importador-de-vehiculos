'use client'

import {
  addressesEqual,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { QuoteCardColumn } from '@/features/share/quote-card-definition'
import { cn } from '@/lib/utils'

/**
 * Nombres y anchos de columna, alineados al `<colgroup>` (§4.a). Sin
 * arrastre todavía — eso es el commit que agrega el gesto de bordes; acá
 * sólo selecciona.
 */
export function ColumnRuler({
  columns,
  selection,
  onSelect,
}: {
  columns: QuoteCardColumn[]
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
}) {
  return (
    <div
      className="flex"
      style={{ width: columns.reduce((s, c) => s + c.width, 0) }}
    >
      {columns.map((column) => {
        const address: NodeAddress = { kind: 'column', columnId: column.id }
        const isSelected = addressesEqual(address, selection)
        return (
          <button
            key={column.id}
            type="button"
            onClick={() => onSelect(address)}
            style={{ width: column.width }}
            className={cn(
              'truncate border-r border-(--color-line) px-1.5 py-1 text-left text-[11px]',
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
          </button>
        )
      })}
    </div>
  )
}
