'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Pencil } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { localInputToISO, instantToLocalInput } from '@/lib/dates'
import type { VehicleFollowUp } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'

type EditableFollowUp = Pick<
  VehicleFollowUp,
  | 'type'
  | 'visibility'
  | 'summary'
  | 'detail'
  | 'is_reminder'
  | 'reminder_at'
  | 'is_client_visible'
>

export function EditVehicleFollowUpButton({
  followUp,
  onUpdate,
}: {
  followUp: EditableFollowUp
  onUpdate: (fd: FormData) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reminder, setReminder] = useState(followUp.is_reminder ?? false)

  function close() {
    setOpen(false)
    setReminder(followUp.is_reminder ?? false)
  }

  async function submit(fd: FormData) {
    setSaving(true)
    const ra = fd.get('reminder_at')
    if (typeof ra === 'string' && ra) {
      fd.set('reminder_at', localInputToISO(ra) ?? ra)
    }
    const res = await onUpdate(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Seguimiento actualizado')
    close()
    router.refresh()
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-(--color-ink-faint) hover:text-(--color-copper)"
        title="Editar seguimiento"
      >
        <Pencil size={13} />
      </button>

      <Modal open={open} onClose={close} title="Editar seguimiento" size="sm">
        <form action={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo">
              <select
                name="type"
                className="select"
                defaultValue={followUp.type}
              >
                <option value="note">Nota</option>
                <option value="call">Llamada</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email</option>
                <option value="visit">Visita</option>
                <option value="meeting">Reunión</option>
                <option value="other">Otro</option>
              </select>
            </Field>
            <Field label="Visibilidad">
              <select
                name="visibility"
                className="select"
                defaultValue={followUp.visibility}
              >
                <option value="private">Privada</option>
                <option value="public">Pública</option>
              </select>
            </Field>
          </div>
          <Field label="Resumen *">
            <input
              name="summary"
              required
              className="input"
              defaultValue={followUp.summary}
            />
          </Field>
          <Field label="Detalle">
            <textarea
              name="detail"
              rows={2}
              className="textarea"
              defaultValue={followUp.detail ?? ''}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_reminder"
              checked={reminder}
              onChange={(e) => setReminder(e.target.checked)}
            />
            Es recordatorio
          </label>
          {reminder && (
            <Field label="Recordar el">
              <input
                name="reminder_at"
                type="datetime-local"
                required
                className="input"
                defaultValue={instantToLocalInput(followUp.reminder_at)}
              />
            </Field>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_client_visible"
              defaultChecked={followUp.is_client_visible}
            />
            Visible para el cliente (lo ve sin saber quién lo cargó)
          </label>
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />} Guardar
            </button>
            <button
              type="button"
              onClick={close}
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
