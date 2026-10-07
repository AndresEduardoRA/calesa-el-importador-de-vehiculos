'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly } from '@/lib/dates'
import type { ActionResult, CustomsDeclarationDetail } from '../types'

const AFORO_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Todavía sin asignar' },
  { value: 'green', label: 'Verde — levante directo' },
  { value: 'yellow', label: 'Amarillo — revisión documental' },
  { value: 'red', label: 'Rojo — reconocimiento físico' },
]

/** Lo que el formulario lee de una declaración al editarla: sus campos, sin sus vehículos. */
export type CustomsFormValues = Pick<
  CustomsDeclarationDetail,
  | 'duiNumber'
  | 'brokerCompanyId'
  | 'aforoChannel'
  | 'acceptedAt'
  | 'taxDueDate'
  | 'customsWarehouse'
  | 'notes'
>

/**
 * Alta/edición de una declaración aduanera. Mismo patrón que ShipmentFormModal. Lo usan la pantalla
 * de declaraciones y la ficha del vehículo: ésta le pasa `title` (para decir que la DUI nace con el
 * vehículo) y `notice` (al editar, a cuántos vehículos alcanza el cambio).
 */
export function CustomsDeclarationFormModal({
  open,
  onClose,
  declaration,
  brokers,
  action,
  title,
  notice,
}: {
  open: boolean
  onClose: () => void
  /** Si viene, el modal edita esta declaración; si no, crea una nueva. */
  declaration?: CustomsFormValues | null
  brokers: { id: string; name: string }[]
  action: (fd: FormData) => Promise<ActionResult>
  /** Reemplaza el título de siempre («Nueva declaración» / «Editar declaración»). */
  title?: string
  /** Un aviso fijo arriba del formulario. */
  notice?: string
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)

  async function submit(fd: FormData) {
    setSaving(true)
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      // Un rechazo de la base (la ventana de la fase, un número repetido) es un mensaje de varios
      // renglones: dura lo que haga falta para leerlo entero.
      toastError(res.error)
      return
    }
    toast.success(
      declaration ? 'Declaración actualizada' : 'Declaración creada',
    )
    router.refresh()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        title ?? (declaration ? 'Editar declaración' : 'Nueva declaración')
      }
    >
      <form action={submit} className="space-y-3">
        {notice && (
          <p
            role="note"
            className="rounded-lg bg-(--color-surface-3) p-2.5 text-[12.5px] text-(--color-ink-soft)"
          >
            {notice}
          </p>
        )}
        <Field label="Número de DUI">
          <input
            name="dui_number"
            type="text"
            defaultValue={declaration?.duiNumber ?? ''}
            className="input"
            placeholder="Se puede dejar vacío mientras el trámite está en curso"
          />
        </Field>

        <Field label="Despachante de aduana">
          <select
            name="broker_company_id"
            defaultValue={declaration?.brokerCompanyId ?? ''}
            className="select"
          >
            <option value="">Sin especificar</option>
            {brokers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Canal de aforo">
          <select
            name="aforo_channel"
            defaultValue={declaration?.aforoChannel ?? ''}
            className="select"
          >
            {AFORO_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha de aceptación">
            <DateTimePicker
              mode="date"
              name="accepted_at"
              defaultValue={parseDateOnly(declaration?.acceptedAt ?? null)}
            />
          </Field>
          <Field label="Plazo de pago de tributos">
            <DateTimePicker
              mode="date"
              name="tax_due_date"
              defaultValue={parseDateOnly(declaration?.taxDueDate ?? null)}
            />
          </Field>
        </div>

        <Field label="Recinto aduanero">
          <input
            name="customs_warehouse"
            type="text"
            defaultValue={declaration?.customsWarehouse ?? ''}
            className="input"
          />
        </Field>

        <Field label="Notas">
          <textarea
            name="notes"
            rows={2}
            defaultValue={declaration?.notes ?? ''}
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
            declaración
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
