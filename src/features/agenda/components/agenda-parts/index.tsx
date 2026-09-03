'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { localInputToISO } from '@/lib/dates'
import type { ActionResult } from '@/features/agenda/types'
import { EventFormFields } from './event-form-fields'

export function NewEventForm({
  action,
  advisors = [],
}: {
  action: (fd: FormData) => Promise<ActionResult>
  advisors?: { id: string; full_name: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function close() {
    setOpen(false)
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
      <button onClick={() => setOpen(true)} className="btn btn-copper">
        <Plus size={15} /> Nuevo evento
      </button>

      <Modal open={open} onClose={close} title="Nuevo evento">
        <form action={submit} className="space-y-4">
          <EventFormFields advisors={advisors} />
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
