'use client'

import { useState } from 'react'
import { Field } from '@/components/ui/ui'
import type { EventVisibility } from '@/types/database'

export interface EventFormInitialValues {
  title?: string
  startsAtLocal?: string
  endsAtLocal?: string
  location?: string
  description?: string
  visibility?: EventVisibility
  recipientIds?: string[]
}

/**
 * Campos del formulario de evento, extraídos de `NewEventForm` para que
 * tanto el modal de alta como el modo alta/edición del drawer los reusen.
 * Sin wrapper propio (fragment) para que el `space-y-*` de quien la use siga
 * aplicando parejo entre estos campos y lo que agregue alrededor (footer,
 * error) — igual que cuando estaban inline en `NewEventForm`.
 */
export function EventFormFields({
  initial,
  advisors,
  autoFocusTitle = true,
}: {
  initial?: EventFormInitialValues
  advisors: { id: string; full_name: string }[]
  autoFocusTitle?: boolean
}) {
  const [visibility, setVisibility] = useState<EventVisibility>(
    initial?.visibility ?? 'private',
  )

  return (
    <>
      <Field label="Título *">
        <input
          name="title"
          required
          className="input"
          autoFocus={autoFocusTitle}
          defaultValue={initial?.title}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Inicio *">
          <input
            name="starts_at"
            type="datetime-local"
            required
            className="input"
            defaultValue={initial?.startsAtLocal}
          />
        </Field>
        <Field label="Fin">
          <input
            name="ends_at"
            type="datetime-local"
            className="input"
            defaultValue={initial?.endsAtLocal}
          />
        </Field>
      </div>
      <Field label="Lugar">
        <input
          name="location"
          className="input"
          defaultValue={initial?.location}
        />
      </Field>
      <Field label="Descripción">
        <textarea
          name="description"
          rows={2}
          className="textarea"
          defaultValue={initial?.description}
        />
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
                <input
                  type="checkbox"
                  name="recipients"
                  value={a.id}
                  defaultChecked={initial?.recipientIds?.includes(a.id)}
                />
                {a.full_name}
              </label>
            ))
          )}
        </div>
      )}
    </>
  )
}
