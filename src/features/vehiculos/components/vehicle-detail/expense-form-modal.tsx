'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { boliviaToday, parseDateOnly } from '@/lib/dates'
import type { ActionResult } from '@/features/vehiculos/types'
import type { VehicleExpenseRow } from '@/features/vehiculos/queries/vehicle-logistics'
import type { ExpenseCategory } from '@/types/database'

export function ExpenseFormModal({
  open,
  onClose,
  expense,
  expenseCategories,
  contactCompanies,
  action,
}: {
  open: boolean
  onClose: () => void
  /** Si viene, el modal edita este gasto; si no, crea uno nuevo. */
  expense?: VehicleExpenseRow | null
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
  action: (fd: FormData) => Promise<ActionResult>
}) {
  const [kind, setKind] = useState<'external' | 'internal'>(
    (expense?.kind as 'external' | 'internal') ?? 'external',
  )
  const [currency, setCurrency] = useState<'usd' | 'bob'>(
    (expense?.currency as 'usd' | 'bob') ?? 'usd',
  )
  const [saving, setSaving] = useState(false)

  async function submit(fd: FormData) {
    setSaving(true)
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(expense ? 'Gasto actualizado' : 'Gasto registrado')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={expense ? 'Editar gasto' : 'Registrar gasto'}
    >
      <form action={submit} className="space-y-3">
        <Field label="Categoría *">
          <select
            name="expense_category_id"
            required
            defaultValue={expense?.expense_category_id ?? ''}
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

        <Field label="Tipo *">
          <div className="flex gap-4 pt-1 text-sm">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="kind"
                value="external"
                checked={kind === 'external'}
                onChange={() => setKind('external')}
              />
              Externo (proveedor)
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="kind"
                value="internal"
                checked={kind === 'internal'}
                onChange={() => setKind('internal')}
              />
              Interno (chapería propia)
            </label>
          </div>
        </Field>

        {kind === 'external' && (
          <Field label="Proveedor *">
            <select
              name="contact_company_id"
              required
              defaultValue={expense?.contact_company_id ?? ''}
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
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Moneda *">
            <select
              name="currency"
              className="select"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'usd' | 'bob')}
            >
              <option value="usd">USD</option>
              <option value="bob">BOB</option>
            </select>
          </Field>
          <Field label="Monto *">
            <input
              name="amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              defaultValue={expense?.amount ?? ''}
              className="input"
            />
          </Field>
        </div>

        {currency === 'bob' && (
          <Field
            label="Tipo de cambio aplicado *"
            hint="Bs. por USD usado para convertir este gasto. No cambia si el TC de referencia se corrige después."
          >
            <input
              name="exchange_rate_applied"
              type="number"
              step="0.0001"
              min="0.0001"
              required
              defaultValue={expense?.exchange_rate_applied ?? ''}
              className="input"
            />
          </Field>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha">
            <DateTimePicker
              mode="date"
              name="expense_date"
              defaultValue={parseDateOnly(
                expense?.expense_date ?? boliviaToday(),
              )}
            />
          </Field>
        </div>

        <Field
          label="Notas"
          hint={
            kind === 'internal'
              ? 'Describe la mano de obra o los repuestos aplicados.'
              : undefined
          }
        >
          <textarea
            name="notes"
            rows={2}
            defaultValue={expense?.notes ?? ''}
            className="input"
          />
        </Field>

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="submit"
            disabled={saving}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />} Guardar
            gasto
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  )
}
