'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, SplitSquareHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { boliviaToday, parseDateOnly, serializeDateOnly } from '@/lib/dates'
import { prorateShipmentGroupFreight } from '../../actions/shipment-group-actions'
import type { EntityVehicleRow } from '../../types'
import type { ExpenseCategory } from '@/types/database'

/** Reparte `totalCents` en `n` partes iguales (en centavos), la última
 *  absorbe el resto para que la suma dé exacto. */
function splitEqually(totalCents: number, n: number): number[] {
  const base = Math.floor(totalCents / n)
  const remainder = totalCents - base * n
  return Array.from({ length: n }, (_, i) =>
    i === n - 1 ? base + remainder : base,
  )
}

/**
 * «Prorratear flete» de un embarque: un gasto de flete por cada vehículo, con la nota que lo ata
 * al embarque por su referencia (`freightNote`). Se mudó del detalle de la entidad vieja al del
 * grupo sin cambiar su forma.
 */
export function ProrateFreightModal({
  open,
  onClose,
  reference,
  vehicles,
  expenseCategories,
  contactCompanies,
}: {
  open: boolean
  onClose: () => void
  reference: string
  vehicles: EntityVehicleRow[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [totalAmount, setTotalAmount] = useState('')
  const [currency, setCurrency] = useState<'usd' | 'bob'>('usd')
  const [exchangeRate, setExchangeRate] = useState('')
  const [expenseDate, setExpenseDate] = useState<Date | null>(() =>
    parseDateOnly(boliviaToday()),
  )
  const [expenseCategoryId, setExpenseCategoryId] = useState(
    expenseCategories[0]?.id ?? '',
  )
  const [contactCompanyId, setContactCompanyId] = useState('')
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleSplitEqually() {
    const total = Number(totalAmount)
    if (!(total > 0) || vehicles.length === 0) {
      return
    }
    const parts = splitEqually(Math.round(total * 100), vehicles.length)
    const next: Record<string, string> = {}
    vehicles.forEach((v, i) => {
      next[v.vehicleId] = ((parts[i] ?? 0) / 100).toFixed(2)
    })
    setAmounts(next)
  }

  const sum = Object.values(amounts).reduce((a, v) => a + (Number(v) || 0), 0)
  const total = Number(totalAmount) || 0
  const matches = total > 0 && Math.abs(sum - total) < 0.01

  async function submit() {
    setError(null)
    if (!expenseCategoryId) {
      setError('La categoría es obligatoria.')
      return
    }
    if (!contactCompanyId) {
      setError('El proveedor (naviera) es obligatorio.')
      return
    }
    if (currency === 'bob' && !(Number(exchangeRate) > 0)) {
      setError('El tipo de cambio aplicado es obligatorio en BOB.')
      return
    }
    if (!matches) {
      setError('La suma de los montos no coincide con el total.')
      return
    }

    setSaving(true)
    const rows = vehicles.map((v) => ({
      vehicleId: v.vehicleId,
      amount: Number(amounts[v.vehicleId] ?? 0),
    }))
    const res = await prorateShipmentGroupFreight(
      reference,
      {
        expenseCategoryId,
        contactCompanyId,
        currency,
        exchangeRateApplied: currency === 'bob' ? Number(exchangeRate) : null,
        expenseDate: expenseDate
          ? serializeDateOnly(expenseDate)
          : boliviaToday(),
        targetTotal: total,
      },
      rows,
    )
    setSaving(false)
    if (res.error) {
      setError(res.error)
      return
    }
    toast.success(`Flete registrado en ${rows.length} vehículo(s)`)
    router.refresh()
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Prorratear flete">
      <div className="space-y-3">
        <p className="text-sm text-(--color-ink-soft)">
          Genera un gasto de flete por cada uno de los {vehicles.length}{' '}
          vehículo(s) del embarque.
        </p>

        <Field label="Categoría *">
          <select
            value={expenseCategoryId}
            onChange={(e) => setExpenseCategoryId(e.target.value)}
            className="select"
          >
            <option value="" disabled>
              Elegir categoría…
            </option>
            {expenseCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Naviera / proveedor *">
          <select
            value={contactCompanyId}
            onChange={(e) => setContactCompanyId(e.target.value)}
            className="select"
          >
            <option value="" disabled>
              Elegir proveedor…
            </option>
            {contactCompanies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Moneda *">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'usd' | 'bob')}
              className="select"
            >
              <option value="usd">USD</option>
              <option value="bob">BOB</option>
            </select>
          </Field>
          <Field label="Monto total *">
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              className="input"
            />
          </Field>
          <Field label="Fecha">
            <DateTimePicker
              mode="date"
              value={expenseDate}
              onChange={setExpenseDate}
            />
          </Field>
        </div>

        {currency === 'bob' && (
          <Field label="Tipo de cambio aplicado *">
            <input
              type="number"
              step="0.0001"
              min="0.0001"
              value={exchangeRate}
              onChange={(e) => setExchangeRate(e.target.value)}
              className="input"
            />
          </Field>
        )}

        <button
          type="button"
          onClick={handleSplitEqually}
          disabled={!(total > 0) || vehicles.length === 0}
          className="btn btn-secondary btn-sm w-full"
        >
          <SplitSquareHorizontal size={14} /> Repartir equitativamente
        </button>

        {vehicles.length > 0 && (
          <div className="max-h-64 space-y-1.5 overflow-y-auto rounded border border-(--color-line) p-2">
            {vehicles.map((v) => (
              <div
                key={v.vehicleId}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span className="min-w-0 truncate">
                  {v.name}{' '}
                  <span className="text-(--color-ink-faint)">
                    · lote {v.lot}
                  </span>
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={amounts[v.vehicleId] ?? ''}
                  onChange={(e) =>
                    setAmounts((prev) => ({
                      ...prev,
                      [v.vehicleId]: e.target.value,
                    }))
                  }
                  className="input w-28 text-right"
                />
              </div>
            ))}
          </div>
        )}

        <div className="flex items-baseline justify-between text-sm">
          <span className="text-(--color-ink-faint)">Suma / total</span>
          <span
            className={`tabular font-semibold ${matches ? 'text-(--color-pine)' : 'text-(--color-rust)'}`}
          >
            {sum.toFixed(2)} / {total.toFixed(2)} {currency.toUpperCase()}
          </span>
        </div>

        {error && <p className="text-sm text-(--color-rust)">{error}</p>}

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="button"
            onClick={submit}
            disabled={saving || !matches}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />} Registrar
            gastos
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  )
}
