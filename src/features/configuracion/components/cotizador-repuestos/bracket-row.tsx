'use client'

import { Trash2 } from 'lucide-react'
import type { LogisticsBracket } from '@/features/configuracion/lib/part-quote-config'
import type { BracketPatch } from '@/features/configuracion/actions/part-quote-config-actions'
import { ConfigNumberCell } from './config-number-cell'
import { CurrencySelect } from './currency-select'

/**
 * Un tramo, celda por celda: cada número es un `XCell` y cada cambio es UNA
 * escritura (`onPatch`). Si la base lo rechaza (un solape, por ejemplo) la pantalla
 * avisa con su mensaje y la celda sigue mostrando lo que hay guardado.
 */
export function BracketRow({
  bracket,
  onPatch,
  onDelete,
}: {
  bracket: LogisticsBracket
  onPatch: (patch: BracketPatch) => void
  onDelete: () => void
}) {
  return (
    <tr
      data-bracket-row
      data-active={bracket.isActive ? 'true' : 'false'}
      className={bracket.isActive ? '' : 'opacity-60'}
    >
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Más de"
          value={bracket.minCost}
          onCommit={(n) => onPatch({ minCost: n })}
        />
      </td>
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Hasta"
          value={bracket.maxCost}
          onCommit={(n) => onPatch({ maxCost: n })}
        />
      </td>
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Logística"
          value={bracket.amount}
          onCommit={(n) => onPatch({ amount: n })}
        />
      </td>
      <td className="px-2 py-1.5">
        <CurrencySelect
          group="Moneda"
          value={bracket.currency}
          onChange={(currency) => onPatch({ currency })}
        />
      </td>
      <td className="px-2 py-1.5 text-center">
        <input
          type="checkbox"
          aria-label="Activo"
          checked={bracket.isActive}
          onChange={(e) => onPatch({ isActive: e.target.checked })}
        />
      </td>
      <td className="px-2 py-1.5 text-right">
        <button
          type="button"
          aria-label="Borrar el tramo"
          onClick={onDelete}
          className="rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust-ink)"
        >
          <Trash2 size={14} aria-hidden />
        </button>
      </td>
    </tr>
  )
}
