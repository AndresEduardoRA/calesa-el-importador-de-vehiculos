'use client'

import { Trash2 } from 'lucide-react'
import type { BoxRate } from '@/features/configuracion/lib/part-quote-config'
import type { BoxRatePatch } from '@/features/configuracion/actions/part-quote-config-actions'
import { ConfigNumberCell } from './config-number-cell'
import { CurrencySelect } from './currency-select'

/** La caja de un tipo de pieza, celda por celda: el monto es un `XCell`, la moneda un selector. */
export function BoxRateRow({
  rate,
  onPatch,
  onDelete,
}: {
  rate: BoxRate
  onPatch: (patch: BoxRatePatch) => void
  onDelete: () => void
}) {
  return (
    <tr data-box-row>
      <td className="px-2 py-1.5 text-[13px]" data-field="type">
        {rate.partTypeName}
      </td>
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Caja"
          value={rate.amount}
          onCommit={(n) => onPatch({ amount: n })}
        />
      </td>
      <td className="px-2 py-1.5">
        <CurrencySelect
          group="Moneda"
          value={rate.currency}
          onChange={(currency) => onPatch({ currency })}
        />
      </td>
      <td className="px-2 py-1.5 text-right">
        <button
          type="button"
          aria-label="Borrar la caja"
          onClick={onDelete}
          className="rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust-ink)"
        >
          <Trash2 size={14} aria-hidden />
        </button>
      </td>
    </tr>
  )
}
