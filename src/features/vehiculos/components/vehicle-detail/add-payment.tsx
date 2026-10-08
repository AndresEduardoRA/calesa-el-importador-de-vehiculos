'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { boliviaToday, parseDateOnly } from '@/lib/dates'
import type { ActionResult } from '@/features/vehiculos/types'

export function AddPayment({
  action,
  leadId,
}: {
  action: (fd: FormData) => Promise<ActionResult>
  leadId: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  async function submit(fd: FormData) {
    setSaving(true)
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Pago registrado')
    setOpen(false)
    router.refresh()
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-ghost btn-sm">
        <Plus size={14} /> Registrar pago
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="Registrar pago">
        <form action={submit} className="space-y-3">
          <input type="hidden" name="lead_id" value={leadId} />
          <Field label="Concepto *">
            <input
              name="concept"
              required
              className="input"
              placeholder="Anticipo, cuota 1…"
              autoFocus
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Monto USD">
              <input
                name="amount_usd"
                type="number"
                step="0.01"
                className="input"
              />
            </Field>
            <Field label="Monto BOB">
              <input
                name="amount_bob"
                type="number"
                step="0.01"
                className="input"
              />
            </Field>
            <Field label="Método">
              <select
                name="payment_method"
                className="select"
                defaultValue="cash"
              >
                <option value="cash">Efectivo</option>
                <option value="transfer">Transferencia</option>
                <option value="card">Tarjeta</option>
                <option value="check">Cheque</option>
                <option value="other">Otro</option>
              </select>
            </Field>
            <Field label="Fecha">
              <DateTimePicker
                mode="date"
                name="payment_date"
                defaultValue={parseDateOnly(boliviaToday())}
              />
            </Field>
          </div>
          <Field label="Referencia">
            <input name="reference" className="input" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_confirmed" /> Confirmado
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="is_bodywork" className="mt-0.5" />
            <span>
              Es pago de chapería
              <span className="block text-xs text-(--color-ink-faint)">
                Sólo los pagos marcados así cuentan para el % pagado de la
                chapería. Siguen sumando al total del vehículo.
              </span>
            </span>
          </label>
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />} Guardar
              pago
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
