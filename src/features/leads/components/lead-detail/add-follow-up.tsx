'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Loader2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { followUpTypeLabel } from '@/lib/utils'
import { localInputToISO } from '@/lib/dates'
import type { FollowUpType } from '@/types/database'
import type { ActionResult } from '@/features/leads/types'
import { FOLLOW_UP_ICON } from '@/features/leads/lib/follow-up-format'

export function AddFollowUp({
  action,
}: {
  action: (fd: FormData) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reminder, setReminder] = useState(false)
  const [selectedType, setSelectedType] = useState<FollowUpType>('call')

  function close() {
    setOpen(false)
    setReminder(false)
    setSelectedType('call')
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    const fd = new FormData(e.currentTarget)
    fd.set('type', selectedType)
    const ra = fd.get('reminder_at')
    if (typeof ra === 'string' && ra) {
      fd.set('reminder_at', localInputToISO(ra) ?? ra)
    }
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Contacto registrado')
    close()
    router.refresh()
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-copper btn-sm">
        <Plus size={14} /> Registrar contacto
      </button>

      <Modal open={open} onClose={close} title="Registrar contacto">
        <form onSubmit={submit} className="space-y-4">
          {/* Tipo — botones visuales */}
          <div>
            <p className="label mb-2">Tipo de contacto</p>
            <div className="flex flex-wrap gap-2">
              {(
                Object.entries(followUpTypeLabel) as [FollowUpType, string][]
              ).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSelectedType(v)}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                    selectedType === v
                      ? 'border-(--color-copper) bg-(--color-copper) text-white'
                      : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)'
                  }`}
                >
                  {FOLLOW_UP_ICON[v]} {l}
                </button>
              ))}
            </div>
          </div>

          <Field label="Resumen *">
            <input
              name="summary"
              required
              className="input"
              placeholder="¿Qué pasó en este contacto?"
              autoFocus
            />
          </Field>

          <Field label="Detalle (opcional)">
            <textarea
              name="detail"
              rows={2}
              className="textarea"
              placeholder="Información adicional, compromisos, próximos pasos…"
            />
          </Field>

          <div className="flex items-center gap-4">
            <Field label="Visibilidad">
              <select
                name="visibility"
                className="select"
                defaultValue="private"
              >
                <option value="private">Privada</option>
                <option value="public">Pública</option>
              </select>
            </Field>

            <label className="flex items-center gap-2 text-sm cursor-pointer pt-5">
              <input
                type="checkbox"
                name="is_reminder"
                checked={reminder}
                onChange={(e) => setReminder(e.target.checked)}
                className="rounded"
              />
              <span>Recordatorio</span>
            </label>
          </div>

          {reminder && (
            <Field label="Fecha y hora del recordatorio">
              <input
                name="reminder_at"
                type="datetime-local"
                required
                className="input"
              />
            </Field>
          )}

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
