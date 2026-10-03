'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import type {
  BoxPartType,
  BoxRate,
} from '@/features/configuracion/lib/part-quote-config'
import {
  DEFAULT_CURRENCY,
  type PartCurrency,
} from '@/features/repuestos/lib/money'
import { ConfigNumberCell } from './config-number-cell'
import { CurrencySelect } from './currency-select'

/**
 * La fila de alta de una caja: tipo de pieza, monto y moneda. Se ofrecen los tipos
 * activos que todavía no tienen caja en la moneda elegida (una por tipo y moneda).
 */
export function AddBoxRateRow({
  partTypes,
  boxRates,
  busy,
  onAdd,
}: {
  partTypes: readonly BoxPartType[]
  boxRates: readonly BoxRate[]
  busy: boolean
  onAdd: (input: {
    partTypeId: string
    amount: number
    currency: PartCurrency
  }) => Promise<boolean>
}) {
  const [currency, setCurrency] = useState<PartCurrency>(DEFAULT_CURRENCY)
  const [partTypeId, setPartTypeId] = useState('')
  const [amount, setAmount] = useState<number | null>(null)

  const taken = new Set(
    boxRates.filter((r) => r.currency === currency).map((r) => r.partTypeId),
  )
  const options = partTypes.filter((t) => t.isActive && !taken.has(t.id))
  // El tipo elegido deja de ofrecerse si cambia la moneda y ya tiene caja en ella.
  const selected = options.some((o) => o.id === partTypeId) ? partTypeId : ''
  const ready = selected !== '' && amount != null

  async function add() {
    if (!ready || amount == null) {
      return
    }
    const ok = await onAdd({ partTypeId: selected, amount, currency })
    if (ok) {
      setPartTypeId('')
      setAmount(null)
    }
  }

  return (
    <tr data-add-box-row className="border-t border-(--color-line)">
      <td className="px-2 py-1.5">
        <select
          aria-label="Nuevo: tipo de pieza"
          value={selected}
          onChange={(e) => setPartTypeId(e.target.value)}
          className="h-8 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[13px] outline-none focus:border-(--color-copper)"
        >
          <option value="">
            {options.length === 0 ? 'Sin tipos sin caja' : 'Elegí el tipo…'}
          </option>
          {options.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </td>
      <td className="px-2 py-1.5">
        <ConfigNumberCell
          group="Nuevo: caja"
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
      <td className="px-2 py-1.5 text-right">
        <button
          type="button"
          onClick={() => void add()}
          disabled={busy || !ready}
          className="btn btn-secondary btn-sm"
        >
          <Plus size={14} aria-hidden /> Agregar caja
        </button>
      </td>
    </tr>
  )
}
