'use client'

import { useEffect, useRef, useState } from 'react'
import { Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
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

const DURATION_SHORTCUTS = [
  { label: '30 min', minutes: 30 },
  { label: '1 h', minutes: 60 },
  { label: '1 h 30', minutes: 90 },
  { label: '2 h', minutes: 120 },
]

const VISIBILITY_OPTIONS: {
  value: EventVisibility
  label: string
  description: string
}[] = [
  {
    value: 'private',
    label: 'Privado',
    description: 'Solo vos lo ves en tu agenda.',
  },
  {
    value: 'public',
    label: 'Todo el equipo',
    description: 'Visible para todos los asesores.',
  },
  {
    value: 'selected',
    label: 'Asesores seleccionados',
    description: 'Elegís quién lo ve y lo recibe.',
  },
]

/**
 * Parsea el mismo string local "YYYY-MM-DDTHH:mm" que produce un
 * `<input type="datetime-local">`, con el mismo criterio que
 * `localInputToISO` (@/lib/dates): `new Date(value)` interpreta ese formato
 * como hora local del navegador.
 */
function parseLocalInput(value: string | undefined): Date | null {
  if (!value) {
    return null
  }
  const date = new Date(value)
  return isNaN(date.getTime()) ? null : date
}

/** Inverso de `parseLocalInput` — arma el string que espera el `FormData`. */
function toLocalInputValue(date: Date | null): string {
  if (!date) {
    return ''
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60000)
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h > 0 && m > 0) {
    return `${h} h ${m} min`
  }
  if (h > 0) {
    return `${h} h`
  }
  return `${m} min`
}

/**
 * Campos del formulario de evento, extraídos de `NewEventForm` para que
 * tanto el modal de alta como el modo alta/edición del drawer los reusen.
 * Sin wrapper propio (fragment) para que el `space-y-*` de quien la use siga
 * aplicando parejo entre estos campos y lo que agregue alrededor (footer,
 * error) — igual que cuando estaban inline en `NewEventForm`.
 *
 * `starts_at`/`ends_at` se eligen con `DateTimePicker` (controlado,
 * `Date | null`) pero siguen viajando en el `FormData` como el mismo string
 * local "YYYY-MM-DDTHH:mm" de siempre, vía un `<input>` puente por campo —
 * así `NewEventForm`/`EventDrawerForm` (su `localInputToISO`) y `actions.ts`
 * no necesitan cambios. Esos puentes son `readOnly` (el estado de React es
 * la única fuente de verdad) y visualmente ocultos con `sr-only`, no con
 * `type="hidden"`: un input hidden queda excluido de la validación nativa
 * de restricciones, y la necesitamos para bloquear un fin anterior al
 * inicio sin tener que interceptar el submit (que vive en otro archivo).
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
  const [startsAt, setStartsAt] = useState<Date | null>(() =>
    parseLocalInput(initial?.startsAtLocal),
  )
  const [endsAt, setEndsAt] = useState<Date | null>(() =>
    parseLocalInput(initial?.endsAtLocal),
  )
  const [hasEnd, setHasEnd] = useState(
    () => parseLocalInput(initial?.endsAtLocal) != null,
  )
  const endsAtBridgeRef = useRef<HTMLInputElement>(null)

  const durationMinutes =
    startsAt && endsAt
      ? Math.round((endsAt.getTime() - startsAt.getTime()) / 60000)
      : null
  const dateOrderInvalid =
    hasEnd &&
    startsAt != null &&
    endsAt != null &&
    endsAt.getTime() <= startsAt.getTime()

  useEffect(() => {
    endsAtBridgeRef.current?.setCustomValidity(
      dateOrderInvalid ? 'El fin debe ser posterior al inicio.' : '',
    )
  }, [dateOrderInvalid])

  function toggleHasEnd(next: boolean) {
    setHasEnd(next)
    if (next && !endsAt && startsAt) {
      setEndsAt(addMinutes(startsAt, 30))
    }
  }

  function pickShortcut(minutes: number) {
    if (startsAt) {
      setEndsAt(addMinutes(startsAt, minutes))
    }
  }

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

      <Field label="Inicio *">
        <DateTimePicker value={startsAt} onChange={setStartsAt} />
        <input
          type="text"
          name="starts_at"
          required
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          value={toLocalInputValue(startsAt)}
          onChange={() => {}}
        />
      </Field>

      <div className="overflow-hidden rounded-lg border border-(--color-line)">
        <div className={cn('p-3', hasEnd && 'bg-(--color-paper)')}>
          <Switch
            checked={hasEnd}
            onChange={toggleHasEnd}
            label="Definir hora de fin"
            hint={
              hasEnd
                ? 'El evento ocupa un rango en el calendario.'
                : 'Sin fin: el evento aparece como un solo punto en la hora de inicio.'
            }
          />
        </div>
        {hasEnd && (
          <div className="space-y-2 border-t border-(--color-line) p-3">
            <Field
              label="Fin"
              hint={
                durationMinutes != null && durationMinutes > 0
                  ? formatDuration(durationMinutes)
                  : undefined
              }
            >
              <DateTimePicker value={endsAt} onChange={setEndsAt} />
            </Field>
            <div className="flex gap-1.5">
              {DURATION_SHORTCUTS.map((s) => {
                const active = durationMinutes === s.minutes
                return (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => pickShortcut(s.minutes)}
                    className={cn(
                      'h-7 rounded-md border px-2.5 text-xs',
                      active
                        ? 'border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-dark)'
                        : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft)',
                    )}
                  >
                    {s.label}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {dateOrderInvalid && (
          <p className="border-t border-(--color-line) px-3 py-2 text-xs text-(--color-rust)">
            El fin debe ser posterior al inicio.
          </p>
        )}
        <input
          ref={endsAtBridgeRef}
          type="text"
          name="ends_at"
          required={hasEnd}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          value={hasEnd ? toLocalInputValue(endsAt) : ''}
          onChange={() => {}}
        />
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
        <div className="space-y-1.5">
          {VISIBILITY_OPTIONS.map((opt) => {
            const active = visibility === opt.value
            return (
              <label
                key={opt.value}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3',
                  active
                    ? 'border-(--color-copper) bg-(--color-copper-soft)'
                    : 'border-(--color-line) bg-(--color-surface-2)',
                )}
              >
                <input
                  type="radio"
                  name="visibility"
                  value={opt.value}
                  checked={active}
                  onChange={() => setVisibility(opt.value)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                    active
                      ? 'border-(--color-copper)'
                      : 'border-(--color-line-strong)',
                  )}
                >
                  {active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-(--color-copper)" />
                  )}
                </span>
                <span>
                  <span className="block text-sm font-medium">{opt.label}</span>
                  <span className="block text-xs text-(--color-ink-faint)">
                    {opt.description}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
      </Field>
      {visibility === 'selected' && (
        <div className="space-y-1.5 rounded-lg border border-(--color-line) p-3">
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
