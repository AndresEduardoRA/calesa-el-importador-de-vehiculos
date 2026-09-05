'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { localInputToISO } from '@/lib/dates'
import {
  EventFormFields,
  type EventFormInitialValues,
} from '@/features/agenda/components/agenda-parts/event-form-fields'
import type { ActionResult } from '@/features/agenda/types'

/**
 * Alta/edición embebida en el drawer — mismos campos que `NewEventForm` vía
 * `EventFormFields`, pero el botón de submit vive en el `footer` del
 * `Drawer` (hermano de este `<form>` en el DOM, no ancestro), asociados por
 * `form={formId}` — el atributo HTML asocia por id en el documento, no por
 * anidamiento de React.
 */
export function EventDrawerForm({
  formId,
  advisors,
  initial,
  onSubmit,
  onSaved,
}: {
  formId: string
  advisors: { id: string; full_name: string }[]
  initial?: EventFormInitialValues
  onSubmit: (fd: FormData) => Promise<ActionResult>
  onSaved: () => void
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(fd: FormData) {
    setSaving(true)
    setError(null)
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
    const res = await onSubmit(fd)
    setSaving(false)
    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
    onSaved()
  }

  return (
    <form id={formId} action={submit} className="space-y-4">
      <p className="-mt-1 text-xs text-(--color-ink-faint)">
        Los campos con * son obligatorios.
      </p>
      <EventFormFields
        advisors={advisors}
        {...(initial ? { initial } : {})}
        autoFocusTitle={false}
      />
      {error && <p className="text-sm text-(--color-rust)">{error}</p>}
      {saving && (
        <p className="flex items-center gap-1.5 text-sm text-(--color-ink-faint)">
          <Loader2 size={14} className="animate-spin" /> Guardando…
        </p>
      )}
    </form>
  )
}
