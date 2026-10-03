'use client'

import { useState } from 'react'
import { parseDateInput } from '../../lib/date-input'
import { CURRENCY_OPTIONS, DEFAULT_CURRENCY } from '../../lib/money'

const CONTROL =
  'h-8 rounded-md border border-(--color-line) bg-(--color-surface) px-2 text-[12.5px] outline-none focus-visible:border-(--color-copper) focus-visible:ring-1 focus-visible:ring-(--color-copper)'

/**
 * El formulario de «registrar un pago del cliente»: fecha (`dd/mm/aaaa`; vacía =
 * hoy en Bolivia), monto, moneda (USD por defecto) y una nota. Un pago no tiene
 * sentido sin monto, así que se pide completo, a diferencia de una compra.
 *
 * Que exista al menos un pago cumple el requisito «el cliente pagó» de un
 * repuesto.
 */
export function AddPaymentForm({
  onAdd,
  onInvalid,
}: {
  /** Devuelve `true` si se registró (entonces se limpia el formulario). */
  onAdd: (payment: {
    paidOn: string | null
    amount: number
    currency: string
    notes: string | null
  }) => Promise<boolean>
  onInvalid: (message: string) => void
}) {
  const [paidOn, setPaidOn] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    const date = parseDateInput(paidOn)
    if (!date.ok) {
      onInvalid(`Fecha de pago: ${date.error}`)
      return
    }
    const value = Number(amount.replace(',', '.'))
    if (!Number.isFinite(value) || value <= 0) {
      onInvalid('Monto: tiene que ser mayor que 0.')
      return
    }
    setBusy(true)
    const created = await onAdd({
      paidOn: date.iso,
      amount: value,
      currency,
      notes: notes.trim() === '' ? null : notes.trim(),
    })
    setBusy(false)
    if (created) {
      setPaidOn('')
      setAmount('')
      setNotes('')
    }
  }

  return (
    <form
      aria-label="Registrar un pago del cliente"
      className="flex flex-wrap items-end gap-2 border-t border-(--color-line) bg-(--color-paper-soft) px-3 py-2"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <label className="flex flex-col gap-1 text-[11px] text-(--color-ink-soft)">
        Fecha
        <input
          type="text"
          inputMode="numeric"
          value={paidOn}
          placeholder="Hoy"
          aria-label="Fecha del pago"
          onChange={(e) => setPaidOn(e.target.value)}
          className={`${CONTROL} w-28`}
        />
      </label>
      <label className="flex flex-col gap-1 text-[11px] text-(--color-ink-soft)">
        Monto
        <input
          type="text"
          inputMode="decimal"
          value={amount}
          aria-label="Monto del pago"
          onChange={(e) => setAmount(e.target.value)}
          className={`${CONTROL} tabular w-32 text-right`}
        />
      </label>
      <label className="flex flex-col gap-1 text-[11px] text-(--color-ink-soft)">
        Moneda
        <select
          value={currency}
          aria-label="Moneda del pago"
          onChange={(e) => setCurrency(e.target.value)}
          className={`${CONTROL} w-24`}
        >
          {CURRENCY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-40 flex-1 flex-col gap-1 text-[11px] text-(--color-ink-soft)">
        Nota
        <input
          type="text"
          value={notes}
          maxLength={2000}
          aria-label="Nota del pago"
          onChange={(e) => setNotes(e.target.value)}
          className={CONTROL}
        />
      </label>
      <button
        type="submit"
        disabled={busy || amount.trim() === ''}
        className="btn btn-copper btn-sm"
      >
        Registrar pago
      </button>
    </form>
  )
}
