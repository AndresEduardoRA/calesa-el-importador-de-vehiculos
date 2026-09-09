'use client'

import { useRef, useState, useTransition } from 'react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import { localInputToISO } from '@/lib/dates'
import { createChatEvent } from '@/features/chat/actions/event-actions'
import { createChatTask } from '@/features/chat/actions/task-actions'
import {
  explainChatEventVisibility,
  resolveChatEventVisibility,
} from '@/features/chat/lib/event-visibility'
import type { ChatConversationMemberOption } from '@/features/chat/types'

const SOLO_YO = '__solo_yo__'

/**
 * Modal compartido para "Evento"/"Tarea" desde el chat. `createChatEvent`/
 * `createChatTask` (chat/actions/) ya existen, están testeados y no se
 * tocan — esto es solo la UI que faltaba.
 *
 * El checklist de destinatarios/asignado es la trampa garantizada de este
 * formulario: React 19 resetea los campos NO CONTROLADOS de un
 * `<form action={fn}>` cuando esa función termina, sin mirar si el
 * resultado fue éxito o `{error}` (nuestras actions nunca tiran). Un
 * `value` de texto controlado sobrevive porque React lo reescribe en cada
 * render; un `checked` de radio/checkbox controlado NO se resincroniza así
 * — el reset nativo lo revierte en silencio a como estaba al montar, y el
 * resaltado visual no lo delata porque lo pinta el estado de React, no el
 * `checked` nativo (ya pasó dos veces en agenda, documentado en
 * ESTADO.md). Mismo arreglo que `event-form-fields.tsx`: los
 * radios/checkboxes visibles quedan sin el `name` que lee el servidor, y un
 * `<input type="text">` puente — controlado, `onChange={() => {}}` — es
 * quien realmente alimenta el `FormData`.
 */
export function ChatCreateModal({
  mode,
  conversationId,
  conversationName,
  isEveryone,
  members,
  initialTitle,
  onClose,
}: {
  mode: 'event' | 'task'
  conversationId: string
  conversationName: string
  isEveryone: boolean
  members: ChatConversationMemberOption[]
  initialTitle: string
  onClose: () => void
}) {
  const isEvent = mode === 'event'
  const [title, setTitle] = useState(initialTitle)
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [startsAtLocal, setStartsAtLocal] = useState('')
  const [endsAtLocal, setEndsAtLocal] = useState('')
  const [dueAtLocal, setDueAtLocal] = useState('')
  const [recipientIds, setRecipientIds] = useState<string[]>(() =>
    isEvent ? members.map((m) => m.id) : [],
  )
  const [assigneeChoice, setAssigneeChoice] = useState(SOLO_YO)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  /**
   * `disabled={pending}` en el botón no alcanza solo: dos `click()` nativos
   * en el mismo tick (doble click real, no dos clicks separados por medio
   * segundo) disparan `onSubmit` dos veces ANTES de que React re-renderice
   * con `pending=true` — confirmado creando dos eventos reales en la
   * verificación de este mismo prompt. Este ref se lee/escribe
   * sincrónicamente, dentro del mismo handler, así que sí corta la segunda
   * llamada aunque la primera todavía no haya generado un re-render.
   */
  const submittingRef = useRef(false)

  function toggleRecipient(id: string) {
    setRecipientIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const visibilityResult = resolveChatEventVisibility({
    isEveryone,
    conversationMemberIds: members.map((m) => m.id),
    selectedMemberIds: recipientIds,
  })
  const explanation = explainChatEventVisibility(
    visibilityResult,
    members.length,
  )
  const assigneeName =
    assigneeChoice === SOLO_YO
      ? null
      : (members.find((m) => m.id === assigneeChoice)?.full_name ?? null)

  function onSubmit(fd: FormData) {
    if (submittingRef.current) {
      return
    }
    submittingRef.current = true
    startTransition(async () => {
      if (isEvent) {
        const startsAt = localInputToISO(fd.get('starts_at') as string)
        const endsAt = localInputToISO(fd.get('ends_at') as string)
        const res = await createChatEvent({
          conversationId,
          title: fd.get('title') as string,
          ...((fd.get('description') as string)
            ? { description: fd.get('description') as string }
            : {}),
          startsAt: startsAt ?? '',
          ...(endsAt ? { endsAt } : {}),
          ...((fd.get('location') as string)
            ? { location: fd.get('location') as string }
            : {}),
          selectedMemberIds: fd.getAll('recipients') as string[],
        })
        if (res.error) {
          submittingRef.current = false
          setError(res.error)
          return
        }
        onClose()
        return
      }

      const dueAt = localInputToISO(fd.get('due_at') as string)
      const assigneeId = fd.get('assigneeId') as string
      const res = await createChatTask({
        conversationId,
        title: fd.get('title') as string,
        ...((fd.get('description') as string)
          ? { description: fd.get('description') as string }
          : {}),
        ...(dueAt ? { dueAt } : {}),
        ...(assigneeId ? { assigneeId } : {}),
      })
      if (res.error) {
        submittingRef.current = false
        setError(res.error)
        return
      }
      onClose()
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isEvent ? 'Agendar desde el chat' : 'Crear una tarea'}
      subtitle={`desde el chat · ${conversationName}`}
    >
      <form action={onSubmit} className="space-y-4">
        {error && <p className="text-sm text-(--color-rust-ink)">{error}</p>}

        <Field label="Título *">
          <input
            name="title"
            required
            autoFocus
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        {isEvent ? (
          <>
            <Field label="Inicio *">
              <input
                type="datetime-local"
                name="starts_at"
                required
                className="input"
                value={startsAtLocal}
                onChange={(e) => setStartsAtLocal(e.target.value)}
              />
            </Field>
            <Field label="Fin">
              <input
                type="datetime-local"
                name="ends_at"
                className="input"
                value={endsAtLocal}
                onChange={(e) => setEndsAtLocal(e.target.value)}
              />
            </Field>
            <Field label="Lugar">
              <input
                name="location"
                className="input"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </Field>
          </>
        ) : (
          <Field label="Vence">
            <input
              type="datetime-local"
              name="due_at"
              className="input"
              value={dueAtLocal}
              onChange={(e) => setDueAtLocal(e.target.value)}
            />
          </Field>
        )}

        <Field label="Descripción">
          <textarea
            name="description"
            rows={2}
            className="textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>

        {isEvent ? (
          <Field label="Para quién">
            <div className="space-y-1.5 rounded-lg border border-(--color-line) p-3">
              {members.length === 0 ? (
                <p className="text-sm text-(--color-ink-faint)">
                  No hay más miembros en esta conversación.
                </p>
              ) : (
                members.map((m) => {
                  const checked = recipientIds.includes(m.id)
                  return (
                    <label
                      key={m.id}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      {/*
                        El checkbox real queda invisible (`sr-only`) — el
                        cuadrito de al lado, pintado desde `checked`
                        (estado de React), es lo único que la persona ve.
                        Un checkbox visible con `checked` nativo revierte
                        solo (sin tocar el estado de React) cuando
                        `form.reset()` corre tras un `action` fallido —
                        confirmado en la verificación de este mismo prompt
                        creando un evento con un error forzado: el checkbox
                        que se acababa de desmarcar volvía a aparecer
                        marcado en el DOM, aunque `recipientIds` (y con él
                        el `FormData` real) seguía correcto. Mismo criterio
                        que las tarjetas de `visibility` en
                        `event-form-fields.tsx`.
                      */}
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRecipient(m.id)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border-2',
                          checked
                            ? 'border-(--color-copper) bg-(--color-copper)'
                            : 'border-line-strong',
                        )}
                      >
                        {checked && (
                          <span className="h-1.5 w-2 -rotate-45 border-b-2 border-l-2 border-white" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {m.full_name}
                      </span>
                      {m.is_blocked && (
                        <span className="badge badge-rust shrink-0 text-[10px]">
                          Bloqueado
                        </span>
                      )}
                    </label>
                  )
                })
              )}
            </div>
            {/*
              Puente a FormData para "recipients" — un checkbox `checked`
              controlado no sobrevive el reset nativo de un
              `<form action={fn}>` fallido, un input de texto controlado sí.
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
            <div className="rounded-lg bg-(--color-surface-2) p-3 text-xs text-(--color-ink-soft)">
              {explanation}
            </div>
          </Field>
        ) : (
          <Field label="Para quién">
            <div className="space-y-1.5 rounded-lg border border-(--color-line) p-3">
              {[
                { id: SOLO_YO, full_name: 'Solo yo', is_blocked: false },
                ...members,
              ].map((m) => {
                const checked = assigneeChoice === m.id
                return (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="radio"
                      name="assignee-option"
                      checked={checked}
                      onChange={() => setAssigneeChoice(m.id)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                        checked
                          ? 'border-(--color-copper)'
                          : 'border-line-strong',
                      )}
                    >
                      {checked && (
                        <span className="h-1.5 w-1.5 rounded-full bg-(--color-copper)" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {m.full_name}
                    </span>
                    {m.is_blocked && (
                      <span className="badge badge-rust shrink-0 text-[10px]">
                        Bloqueado
                      </span>
                    )}
                  </label>
                )
              })}
            </div>
            {/* Puente a FormData para "assigneeId" — mismo motivo que arriba. */}
            <input
              type="text"
              name="assigneeId"
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
              value={assigneeChoice === SOLO_YO ? '' : assigneeChoice}
              onChange={() => {}}
            />
            <div className="rounded-lg bg-(--color-surface-2) p-3 text-xs text-(--color-ink-soft)">
              {assigneeName
                ? `Se asigna a ${assigneeName}.`
                : 'Se asigna a vos (Solo yo).'}
            </div>
          </Field>
        )}

        <div className="flex justify-end gap-2 border-t border-(--color-line) pt-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={pending || title.trim() === ''}
            className={cn('btn btn-primary')}
          >
            {isEvent ? 'Crear evento' : 'Crear tarea'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
