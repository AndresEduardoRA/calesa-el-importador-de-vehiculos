'use client'

import { Trash2 } from 'lucide-react'
import type { BoxSizePatch } from '@/features/configuracion/actions/part-quote-config-actions'
import type { BoxSize } from '@/features/configuracion/lib/part-quote-config'
import { ConfigNumberCell } from './config-number-cell'
import { CurrencySelect } from './currency-select'

/** Un tamaño de caja estándar, celda por celda: el monto es un `XCell`, la moneda un selector. */
export function BoxSizeRow({
  size,
  onPatch,
  onDelete,
}: {
  size: BoxSize
  onPatch: (patch: BoxSizePatch) => void
  onDelete: () => void
}) {
  return (
    <tr
      data-size-row
      data-active={size.isActive ? 'true' : 'false'}
      className={size.isActive ? '' : 'opacity-60'}
    >
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Tamaño"
          value={size.amount}
          onCommit={(n) => onPatch({ amount: n })}
        />
      </td>
      <td className="px-2 py-1.5">
        <CurrencySelect
          group="Moneda"
          value={size.currency}
          onChange={(currency) => onPatch({ currency })}
        />
      </td>
      <td className="px-2 py-1.5 text-center">
        <input
          type="checkbox"
          aria-label="Activo"
          checked={size.isActive}
          onChange={(e) => onPatch({ isActive: e.target.checked })}
        />
      </td>
      <td className="px-2 py-1.5 text-right">
        <button
          type="button"
          aria-label="Borrar el tamaño"
          onClick={onDelete}
          className="rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust-ink)"
        >
          <Trash2 size={14} aria-hidden />
        </button>
      </td>
    </tr>
  )
}
