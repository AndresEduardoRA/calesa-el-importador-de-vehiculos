'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
  suggestedMinCost,
  type LogisticsBracket,
} from '@/features/configuracion/lib/part-quote-config'
import {
  DEFAULT_CURRENCY,
  type PartCurrency,
} from '@/features/repuestos/lib/money'
import { ConfigNumberCell } from './config-number-cell'
import { CurrencySelect } from './currency-select'

/**
 * La fila de alta de un tramo. «Más de» arranca en el límite superior del último
 * tramo activo de la moneda (los tramos van uno a continuación del otro) y se puede
 * cambiar; «Hasta» y el monto arrancan vacíos: un tramo sin límite superior no es un
 * tramo. Mientras falte alguno, «Agregar tramo» no hace nada.
 */
export function AddBracketRow({
  brackets,
  busy,
  onAdd,
}: {
  brackets: readonly LogisticsBracket[]
  busy: boolean
  onAdd: (input: {
    minCost: number
    maxCost: number
    amount: number
    currency: PartCurrency
  }) => Promise<boolean>
}) {
  const [currency, setCurrency] = useState<PartCurrency>(DEFAULT_CURRENCY)
  // `null` = «sigue al último tramo»; un número = la persona lo cambió a mano.
  const [minOverride, setMinOverride] = useState<number | null>(null)
  const [maxCost, setMaxCost] = useState<number | null>(null)
  const [amount, setAmount] = useState<number | null>(null)

  const minCost = minOverride ?? suggestedMinCost(brackets, currency)
  const ready = maxCost != null && amount != null

  async function add() {
    if (maxCost == null || amount == null) {
      return
    }
    const ok = await onAdd({ minCost, maxCost, amount, currency })
    if (ok) {
      setMinOverride(null)
      setMaxCost(null)
      setAmount(null)
    }
  }

  return (
    <tr data-add-bracket-row className="border-t border-(--color-line)">
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Nuevo: más de"
          value={minCost}
          onCommit={setMinOverride}
        />
      </td>
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Nuevo: hasta"
          value={maxCost ?? 0}
          empty={maxCost == null}
          onCommit={setMaxCost}
        />
      </td>
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Nuevo: logística"
          value={amount ?? 0}
          empty={amount == null}
          onCommit={setAmount}
        />
      </td>
      <td className="px-2 py-1.5">
        <CurrencySelect
          group="Nuevo: moneda"
          value={currency}
          onChange={(c) => {
            setCurrency(c)
            setMinOverride(null)
          }}
        />
      </td>
      <td colSpan={2} className="px-2 py-1.5 text-right">
        <button
          type="button"
          onClick={() => void add()}
          disabled={busy || !ready}
          className="btn btn-secondary btn-sm"
        >
          <Plus size={14} aria-hidden /> Agregar tramo
        </button>
      </td>
    </tr>
  )
}
