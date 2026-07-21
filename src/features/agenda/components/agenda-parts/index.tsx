'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Loader2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { localInputToISO } from '@/lib/dates'
import type { ActionResult } from '@/features/agenda/types'
import type { EventVisibility } from '@/types/database'

export function NewEventForm({
  action,
  advisors,
}: {
  action: (fd: FormData) => Promise<ActionResult>
  advisors: { id: string; full_name: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [visibility, setVisibility] = useState<EventVisibility>('private')

  function close() {
    setOpen(false)
    setVisibility('private')
    setError(null)
  }

  async function submit(fd: FormData) {
    setSaving(true)
    setError(null)
    // datetime-local → ISO UTC en el navegador (zona del usuario, Bolivia). Sin
    // esto, el server (UTC) interpretaría "15:00" como 15:00 UTC (corrimiento 4h).
    const starts = localInputToISO(fd.get('starts_at') as string | null)
    const ends = localInputToISO(fd.get('ends_at') as string | null)
    if (starts) {
      fd.set('starts_at', starts)
    } else {
      fd.delete('starts_at')
    }
    if (ends) {
      fd.set('ends_at', ends)
    } else {
      fd.delete('ends_at')
    }
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      return setError(res.error)
    }
    close()
    router.refresh()
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-copper btn-sm">
        <Plus size={15} /> Nuevo evento
      </button>

      <Modal open={open} onClose={close} title="Nuevo evento">
        <form action={submit} className="space-y-4">
          <Field label="Título *">
            <input name="title" required className="input" autoFocus />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Inicio *">
              <input
                name="starts_at"
                type="datetime-local"
                required
                className="input"
              />
            </Field>
            <Field label="Fin">
              <input name="ends_at" type="datetime-local" className="input" />
            </Field>
          </div>
          <Field label="Lugar">
            <input name="location" className="input" />
          </Field>
          <Field label="Descripción">
            <textarea name="description" rows={2} className="textarea" />
          </Field>
          <Field label="Visibilidad">
            <select
              name="visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as EventVisibility)}
              className="select"
            >
              <option value="private">Privado</option>
              <option value="public">Todos los asesores</option>
              <option value="selected">Asesores seleccionados</option>
            </select>
          </Field>
          {visibility === 'selected' && (
            <div className="space-y-1.5 rounded border border-(--color-line) p-3">
              {advisors.length === 0 ? (
                <p className="text-sm text-(--color-ink-faint)">
                  No hay asesores disponibles.
                </p>
              ) : (
                advisors.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="recipients" value={a.id} />
                    {a.full_name}
                  </label>
                ))
              )}
            </div>
          )}
          {error && <p className="text-sm text-(--color-rust)">{error}</p>}
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="button"
              onClick={close}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />} Guardar
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
