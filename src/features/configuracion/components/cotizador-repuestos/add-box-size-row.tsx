'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
  DEFAULT_CURRENCY,
  type PartCurrency,
} from '@/features/repuestos/lib/money'
import { ConfigNumberCell } from './config-number-cell'
import { CurrencySelect } from './currency-select'

/** La fila de alta de un tamaño de caja: monto y moneda (activo desde el alta). */
export function AddBoxSizeRow({
  busy,
  onAdd,
}: {
  busy: boolean
  onAdd: (input: {
    amount: number
    currency: PartCurrency
    isActive: boolean
  }) => Promise<boolean>
}) {
  const [currency, setCurrency] = useState<PartCurrency>(DEFAULT_CURRENCY)
  const [amount, setAmount] = useState<number | null>(null)

  async function add() {
    if (amount == null) {
      return
    }
    const ok = await onAdd({ amount, currency, isActive: true })
    if (ok) {
      setAmount(null)
    }
  }

  return (
    <tr data-add-size-row className="border-t border-(--color-line)">
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Nuevo: tamaño"
          value={amount ?? 0}
          empty={amount == null}
          onCommit={setAmount}
        />
      </td>
      <td className="px-2 py-1.5">
        <CurrencySelect
          group="Nuevo: moneda"
          value={currency}
          onChange={setCurrency}
        />
      </td>
      <td />
      <td className="px-2 py-1.5 text-right">
        <button
          type="button"
          onClick={() => void add()}
          disabled={busy || amount == null}
          className="btn btn-secondary btn-sm"
        >
          <Plus size={14} aria-hidden /> Agregar tamaño
        </button>
      </td>
    </tr>
  )
}
