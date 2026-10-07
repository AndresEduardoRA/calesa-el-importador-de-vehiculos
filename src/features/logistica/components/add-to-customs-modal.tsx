'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { fmtDate } from '@/lib/dates'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import type { AddableCustomsDeclaration } from '../queries/vehicle-customs'
import type { ActionResult } from '../types'

/** Cómo se nombra una declaración en la lista: su número, o —sin número todavía— su fecha de alta. */
function optionLabel(d: AddableCustomsDeclaration): string {
  const name = d.duiNumber ?? `Sin número (creada el ${fmtDate(d.createdAt)})`
  return `${name} · ${d.vehicleCount === 1 ? '1 vehículo' : `${d.vehicleCount} vehículos`}`
}

/**
 * Sumar el vehículo de la ficha a una declaración que ya existe. Sólo se ofrecen las abiertas (sin
 * canal de aforo): la aduana presentó las demás con una composición de vehículos y cambiarla es una
 * rectificación ante ella. La lista llega de la página (`getVehicleCustomsCard`); la acción, ya
 * atada al vehículo, recibe el id de la elegida.
 */
export function AddToCustomsModal({
  open,
  onClose,
  declarations,
  action,
}: {
  open: boolean
  onClose: () => void
  declarations: AddableCustomsDeclaration[]
  action: (declarationId: string) => Promise<ActionResult>
}) {
  const [saving, setSaving] = useState(false)

  async function submit(fd: FormData) {
    const declarationId = String(fd.get('declaration_id') ?? '')
    if (!declarationId) {
      toastError('Elegí la declaración a la que sumarlo.')
      return
    }
    setSaving(true)
    const res = await action(declarationId)
    setSaving(false)
    if (res.error) {
      toastError(res.error)
      return
    }
    toast.success('Vehículo sumado a la declaración')
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Sumar a una declaración">
      <form action={submit} className="space-y-3">
        <Field
          label="Declaración"
          hint="Sólo se ofrecen las que todavía no tienen canal de aforo."
        >
          <select name="declaration_id" defaultValue="" className="select">
            <option value="">Elegí una declaración…</option>
            {declarations.map((d) => (
              <option key={d.id} value={d.id}>
                {optionLabel(d)}
              </option>
            ))}
          </select>
        </Field>

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="submit"
            disabled={saving}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />} Sumar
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
