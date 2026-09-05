'use client'

import { useState } from 'react'
import { Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'

export interface TaskFormInitialValues {
  title?: string
  dueAtLocal?: string
  description?: string
}

/** Mismo criterio que `parseLocalInput`/`toLocalInputValue` de
 *  `event-form-fields.tsx`: el mismo string local "YYYY-MM-DDTHH:mm" que
 *  produce un `<input type="datetime-local">`. */
function parseLocalInput(value: string | undefined): Date | null {
  if (!value) {
    return null
  }
  const date = new Date(value)
  return isNaN(date.getTime()) ? null : date
}

function toLocalInputValue(date: Date | null): string {
  if (!date) {
    return ''
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Campos de una tarea: Título, Vence (**requerido**, a diferencia del "Fin"
 * opcional de un evento — una tarea sin fecha no tiene dónde ir en un
 * calendario) y Notas. Sin campo de responsable: vive en `TaskDrawerForm`,
 * solo al crear — el GRANT UPDATE de `tasks` no permite escribir
 * `assignee_id` fuera de la RPC `reassign_task`, fuera de alcance acá.
 *
 * `due_at` usa `DateTimePicker` (controlado) con el mismo puente de
 * `FormData` que ya prueba `EventFormFields`: `onChange={() => {}}`, nunca
 * `readOnly` (un input de texto `readOnly` queda excluido de la validación
 * nativa de restricciones, y acá se necesita `required`).
 */
export function TaskFormFields({
  initial,
  autoFocusTitle = true,
}: {
  initial?: TaskFormInitialValues
  autoFocusTitle?: boolean
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [dueAt, setDueAt] = useState<Date | null>(() =>
    parseLocalInput(initial?.dueAtLocal),
  )

  return (
    <>
      <Field label="Título *">
        <input
          name="title"
          required
          className="input"
          autoFocus={autoFocusTitle}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>

      <Field label="Vence *">
        <DateTimePicker value={dueAt} onChange={setDueAt} />
        <input
          type="text"
          name="due_at"
          required
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          value={toLocalInputValue(dueAt)}
          onChange={() => {}}
        />
      </Field>

      <Field label="Notas">
        <textarea
          name="description"
          rows={2}
          className="textarea"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
    </>
  )
}
