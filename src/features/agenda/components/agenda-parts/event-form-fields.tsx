'use client'

import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { formatDurationShort } from '@/features/agenda/lib/calendar-grid'
import {
  EVENT_VISIBILITY_ORDER,
  EVENT_VISIBILITY_TREATMENT,
} from '@/features/agenda/lib/event-visibility'
import type { EventVisibility } from '@/types/database'

/** Separador de sección — mismo look que el label "Notas" del drawer de
 * detalle, para partir un formulario largo sin agregar un componente nuevo. */
function SectionDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold tracking-wide text-(--color-ink-faint) uppercase">
        {label}
      </span>
      <span className="h-px flex-1 bg-(--color-line)" />
    </div>
  )
}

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
}[] = EVENT_VISIBILITY_ORDER.map((value) => ({
  value,
  label: EVENT_VISIBILITY_TREATMENT[value].formLabel,
  description: EVENT_VISIBILITY_TREATMENT[value].description,
}))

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
 * no necesitan cambios. Esos puentes son controlados con
 * `onChange={() => {}}` (nunca `readOnly`: un input de texto readOnly queda
 * excluido de la validación nativa de restricciones, igual que
 * `type="hidden"` — la necesitamos para bloquear un fin anterior al inicio
 * sin tener que interceptar el submit, que vive en otro archivo) y
 * visualmente ocultos con `sr-only`.
 *
 * `visibility` y `recipients` (los destinatarios tildados) usan el mismo
 * puente de texto controlado, por un motivo distinto: React 19 resetea los
 * campos de un `<form action={fn}>` cuando esa función termina, sin mirar
 * si el resultado fue éxito o `{error}` — un `value` de texto controlado
 * sobrevive porque React lo vuelve a escribir en cada render, pero un
 * `checked` de radio/checkbox controlado no se resincroniza así, y el
 * reset nativo lo revierte en silencio a como estaba al montar (el
 * resaltado visual de las tarjetas/checkboxes no lo delata, porque lo pinta
 * el estado de React, no el `checked` nativo — solo se ve mirando el
 * `FormData` real). Los radios/checkboxes visibles siguen siendo la UI
 * interactiva real; ya no llevan el `name` que lee el servidor.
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
  const [title, setTitle] = useState(initial?.title ?? '')
  const [location, setLocation] = useState(initial?.location ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [recipientIds, setRecipientIds] = useState<string[]>(
    initial?.recipientIds ?? [],
  )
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

  function toggleRecipient(id: string) {
    setRecipientIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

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

      <SectionDivider label="Cuándo" />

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
                  ? formatDurationShort(durationMinutes)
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

      <SectionDivider label="Detalles" />

      <Field label="Lugar">
        <input
          name="location"
          className="input"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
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

      <SectionDivider label="Quién lo ve" />

      <div>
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
                  name="visibility-option"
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
      </div>
      {/*
        Puente a FormData para "visibility": un radio con `checked` no se
        re-sincroniza con el estado de React en cada render (a diferencia de
        `value` en un input de texto), así que el `form.reset()` nativo que
        React dispara tras un `action` fallido lo revertía en silencio a la
        opción con la que montó el formulario — el resaltado visual de la
        tarjeta seguía "bien" (lo pinta `active`, no el radio), pero el
        FormData real que se reenviaba en el siguiente intento ya no
        coincidía. Mismo puente de texto controlado que ya usan
        `starts_at`/`ends_at`.
      */}
      <input
        type="text"
        name="visibility"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        value={visibility}
        onChange={() => {}}
      />
      {visibility === 'selected' && (
        <div className="space-y-0.5 rounded-lg border border-(--color-line) p-1">
          {advisors.length === 0 ? (
            <p className="p-2 text-sm text-(--color-ink-faint)">
              No hay asesores disponibles.
            </p>
          ) : (
            advisors.map((a) => {
              const checked = recipientIds.includes(a.id)
              return (
                <label
                  key={a.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm hover:bg-(--color-surface-2)"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRecipient(a.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                      checked
                        ? 'border-(--color-copper) bg-(--color-copper) text-white'
                        : 'border-(--color-line-strong)',
                    )}
                  >
                    {checked && <Check size={11} strokeWidth={3} />}
                  </span>
                  {a.full_name}
                </label>
              )
            })
          )}
        </div>
      )}
      {/*
        Puente a FormData para "recipients": mismo motivo que el de
        "visibility" arriba, pero acá el campo es multivaluado — un
        `<input type="text">` controlado por id seleccionado (en vez de un
        `defaultChecked`/`checked` por casilla) reproduce el mismo
        `formData.getAll('recipients')` de siempre sin depender del
        `checked` nativo.
      */}
      {recipientIds.map((id) => (
        <input
          key={id}
          type="text"
          name="recipients"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          value={id}
          onChange={() => {}}
        />
      ))}
    </>
  )
}
