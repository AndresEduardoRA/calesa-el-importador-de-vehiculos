'use client'

import { useId, useState } from 'react'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import { instantToLocalInput } from '@/lib/dates'
import { canManageEvent } from '@/features/agenda/lib/event-permissions'
import { EVENT_STATUS_TREATMENT } from '@/features/agenda/lib/event-status'
import type { ActionResult } from '@/features/agenda/types'
import type { EventFormInitialValues } from '@/features/agenda/components/agenda-parts/event-form-fields'
import type { FollowUpStatus, Profile } from '@/types/database'
import { EventActionsRow } from './event-actions-row'
import { EventDrawerForm } from './event-drawer-form'
import {
  EventDrawerView,
  type EventQuickDrawerEvent,
} from './event-drawer-view'

const CANNOT_MANAGE_REASON =
  'Solo quien creó el evento o un administrador puede modificarlo.'

/**
 * Único punto con estado propio del drawer: qué evento se ve/edita, o si
 * está en modo alta. `EventActions`/alta antes vivían separados; ahora un
 * solo panel cubre ver, editar, crear y borrar.
 *
 * Todas las capacidades nuevas (crear/editar/borrar/duplicar/gate de
 * permisos) son props opcionales con default "no disponible" —
 * `advisor-reminders.tsx` (dashboard) sigue pasando solo
 * `event`/`onClose`/`onStatus` y se comporta exactamente igual que antes de
 * este cambio.
 *
 * "Duplicar" reabre este mismo drawer en modo alta (`createDraft.initial`)
 * precargado con `eventInitialValues` del evento que se estaba viendo — no
 * es un cuarto modo propio, reusa `creating` tal cual.
 */
export function EventQuickDrawer({
  event,
  createDraft = null,
  onClose,
  onStatus,
  onCreate,
  onUpdate,
  onDelete,
  onDuplicate,
  advisors = [],
  currentProfile,
  creatorName = null,
  recipientsByEvent = {},
  viewExtra,
}: {
  event: EventQuickDrawerEvent | null
  createDraft?: {
    defaultDateKey: string
    initial?: EventFormInitialValues
  } | null
  onClose: () => void
  onStatus: (id: string, status: FollowUpStatus) => Promise<ActionResult>
  onCreate?: (fd: FormData) => Promise<ActionResult>
  onUpdate?: (id: string, fd: FormData) => Promise<ActionResult>
  onDelete?: (id: string) => Promise<ActionResult>
  /** undefined ⇒ no se ofrece duplicar (p. ej. sin alta disponible en este mount). */
  onDuplicate?: (initial: EventFormInitialValues) => void
  advisors?: { id: string; full_name: string }[]
  currentProfile?: Pick<Profile, 'id' | 'role'>
  creatorName?: string | null
  recipientsByEvent?: Record<string, string[]>
  /** Contenido extra tras `EventDrawerView` en modo vista (p. ej. "Ver en agenda" desde el chat). Ausente en `/agenda`. */
  viewExtra?: React.ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const formId = useId()
  const { confirm, dialog } = useConfirm()

  // Volver a modo vista cada vez que cambia (o se cierra) el evento abierto.
  // Ajuste durante el render, no en un efecto — evita el re-render en
  // cascada que un setState síncrono dentro de useEffect provocaría.
  const [trackedEventId, setTrackedEventId] = useState(event?.id)
  if (event?.id !== trackedEventId) {
    setTrackedEventId(event?.id)
    setEditing(false)
  }

  async function handleDelete(): Promise<ActionResult> {
    if (!event || !onDelete) {
      return { ok: true }
    }
    const ok = await confirm(
      '¿Eliminar este evento? Esta acción no se puede deshacer.',
      {
        title: 'Eliminar evento',
        confirmLabel: 'Eliminar',
      },
    )
    if (!ok) {
      return { ok: true }
    }
    const res = await onDelete(event.id)
    if (!res.error) {
      onClose()
    }
    return res
  }

  const creating = createDraft != null && !!onCreate
  const isEditingExisting = event != null && editing && !!onUpdate
  const isViewing = event != null && !creating && !isEditingExisting

  const canManage =
    currentProfile && event ? canManageEvent(currentProfile, event) : true

  // Misma transformación para el modo edición y para "Duplicar" (arma un
  // `EventFormInitialValues` a partir del evento abierto) — se calcula una
  // sola vez acá porque ambos casos la necesitan idéntica.
  const eventInitialValues: EventFormInitialValues | undefined = event
    ? {
        title: event.title,
        startsAtLocal: instantToLocalInput(event.starts_at),
        endsAtLocal: instantToLocalInput(event.ends_at),
        visibility: event.visibility ?? 'private',
        recipientIds: recipientsByEvent[event.id] ?? [],
        ...(event.location ? { location: event.location } : {}),
        ...(event.description ? { description: event.description } : {}),
      }
    : undefined
  const editInitial = isEditingExisting ? eventInitialValues : undefined

  const title = creating ? (
    'Nuevo evento'
  ) : isEditingExisting ? (
    'Editar evento'
  ) : (
    <span
      style={
        event?.status === 'cancelled'
          ? { textDecoration: 'line-through' }
          : undefined
      }
    >
      {event?.title ?? 'Evento'}
    </span>
  )

  const headerExtra = isViewing && event && (
    <span
      className="rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold"
      style={{
        background: EVENT_STATUS_TREATMENT[event.status].bg,
        color: EVENT_STATUS_TREATMENT[event.status].fg,
      }}
    >
      {EVENT_STATUS_TREATMENT[event.status].label}
    </span>
  )

  const footer = creating ? (
    <div className="flex gap-2">
      <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
        Cancelar
      </button>
      <button type="submit" form={formId} className="btn btn-copper btn-sm">
        Crear evento
      </button>
    </div>
  ) : isEditingExisting ? (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="btn btn-ghost btn-sm"
      >
        Cancelar
      </button>
      <button type="submit" form={formId} className="btn btn-copper btn-sm">
        Guardar cambios
      </button>
    </div>
  ) : isViewing && event ? (
    <EventActionsRow
      id={event.id}
      status={event.status}
      onStatus={onStatus}
      {...(onUpdate ? { onEdit: () => setEditing(true) } : {})}
      {...(onDelete ? { onDelete: handleDelete } : {})}
      {...(onDuplicate && eventInitialValues
        ? { onDuplicate: () => onDuplicate(eventInitialValues) }
        : {})}
      canManage={canManage}
      {...(canManage ? {} : { disabledReason: CANNOT_MANAGE_REASON })}
    />
  ) : null

  return (
    <>
      <Drawer
        open={event !== null || creating}
        onClose={onClose}
        title={title}
        headerExtra={headerExtra || undefined}
        side="right"
        size="md"
        footer={footer}
      >
        {creating && createDraft && onCreate ? (
          <EventDrawerForm
            formId={formId}
            advisors={advisors}
            initial={{
              startsAtLocal: `${createDraft.defaultDateKey}T09:00`,
              ...createDraft.initial,
            }}
            onSubmit={onCreate}
            onSaved={onClose}
          />
        ) : isEditingExisting && event && onUpdate ? (
          <EventDrawerForm
            formId={formId}
            advisors={advisors}
            {...(editInitial ? { initial: editInitial } : {})}
            onSubmit={(fd) => onUpdate(event.id, fd)}
            onSaved={() => setEditing(false)}
          />
        ) : isViewing && event ? (
          <>
            <EventDrawerView event={event} creatorName={creatorName} />
            {viewExtra}
          </>
        ) : null}
      </Drawer>
      {dialog}
    </>
  )
}
