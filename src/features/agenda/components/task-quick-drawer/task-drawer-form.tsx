'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { localInputToISO } from '@/lib/dates'
import { Field } from '@/components/ui/ui'
import {
  TaskFormFields,
  type TaskFormInitialValues,
} from '@/features/agenda/components/agenda-parts/task-form-fields'
import type { ActionResult } from '@/features/agenda/types'

const SOLO_YO = '__solo_yo__'

/**
 * Alta/edición embebida — mismo patrón que `EventDrawerForm` (submit en el
 * `footer` del `Drawer`, asociado por `form={formId}`). El bloque "Para
 * quién" solo se muestra al crear (`mode === 'create'`): el GRANT UPDATE de
 * `tasks` no incluye `assignee_id` (`20260904090000`), así que el
 * formulario de edición no ofrece ningún campo de responsable — evita
 * ofrecer una acción que terminaría en `42501`. Mismo puente de texto
 * controlado (sentinel `SOLO_YO`) que ya prueba `ChatCreateModal` en su modo
 * tarea.
 */
export function TaskDrawerForm({
  formId,
  mode,
  advisors,
  initial,
  onSubmit,
  onSaved,
}: {
  formId: string
  mode: 'create' | 'edit'
  advisors: { id: string; full_name: string }[]
  initial?: TaskFormInitialValues
  onSubmit: (fd: FormData) => Promise<ActionResult>
  onSaved: () => void
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [assigneeChoice, setAssigneeChoice] = useState(SOLO_YO)

  async function submit(fd: FormData) {
    setSaving(true)
    setError(null)
    const dueAt = localInputToISO(fd.get('due_at') as string | null)
    if (dueAt) {
      fd.set('due_at', dueAt)
    } else {
      fd.delete('due_at')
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
      <TaskFormFields
        {...(initial ? { initial } : {})}
        autoFocusTitle={false}
      />

      {mode === 'create' && (
        <Field label="Para quién">
          <div className="space-y-1.5 rounded-lg border border-(--color-line) p-3">
            {[{ id: SOLO_YO, full_name: 'Solo yo' }, ...advisors].map((a) => {
              const checked = assigneeChoice === a.id
              return (
                <label
                  key={a.id}
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="radio"
                    name="assignee-option"
                    checked={checked}
                    onChange={() => setAssigneeChoice(a.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                      checked
                        ? 'border-(--color-copper)'
                        : 'border-(--color-line-strong)',
                    )}
                  >
                    {checked && (
                      <span className="h-1.5 w-1.5 rounded-full bg-(--color-copper)" />
                    )}
                  </span>
                  {a.full_name}
                </label>
              )
            })}
          </div>
          {/*
            Puente a FormData para "assignee_id" — un radio `checked`
            controlado no sobrevive el reset nativo de un
            `<form action={fn}>` fallido, un input de texto controlado sí
            (mismo criterio que `visibility`/`recipients` en
            `EventFormFields`).
          */}
          <input
            type="text"
            name="assignee_id"
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            value={assigneeChoice === SOLO_YO ? '' : assigneeChoice}
            onChange={() => {}}
          />
        </Field>
      )}

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}
      {saving && (
        <p className="flex items-center gap-1.5 text-sm text-(--color-ink-faint)">
          <Loader2 size={14} className="animate-spin" /> Guardando…
        </p>
      )}
    </form>
  )
}
