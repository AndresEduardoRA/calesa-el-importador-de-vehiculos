'use client'

import { useId, useState } from 'react'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import { instantToLocalInput } from '@/lib/dates'
import { canManageEvent } from '@/features/agenda/lib/event-permissions'
import type { ActionResult } from '@/features/agenda/types'
import type { EventFormInitialValues } from '@/features/agenda/components/agenda-parts/event-form-fields'
import type { EventRow, FollowUpStatus, Profile } from '@/types/database'
import { EventActionsRow } from './event-actions-row'
import { EventDrawerForm } from './event-drawer-form'
import { EventDrawerView } from './event-drawer-view'

const CANNOT_MANAGE_REASON =
  'Solo quien creó el evento o un administrador puede modificarlo.'

/**
 * Único punto con estado propio del drawer: qué evento se ve/edita, o si
 * está en modo alta. `EventActions`/alta antes vivían separados; ahora un
 * solo panel cubre ver, editar, crear y borrar.
 *
 * Todas las capacidades nuevas (crear/editar/borrar/gate de permisos) son
 * props opcionales con default "no disponible" — `advisor-reminders.tsx`
 * (dashboard) sigue pasando solo `event`/`onClose`/`onStatus` y se comporta
 * exactamente igual que antes de este cambio.
 */
export function EventQuickDrawer({
  event,
  createDraft = null,
  onClose,
  onStatus,
  onCreate,
  onUpdate,
  onDelete,
  advisors = [],
  currentProfile,
  creatorName = null,
  recipientsByEvent = {},
}: {
  event: EventRow | null
  createDraft?: { defaultDateKey: string } | null
  onClose: () => void
  onStatus: (id: string, status: FollowUpStatus) => Promise<ActionResult>
  onCreate?: (fd: FormData) => Promise<ActionResult>
  onUpdate?: (id: string, fd: FormData) => Promise<ActionResult>
  onDelete?: (id: string) => Promise<ActionResult>
  advisors?: { id: string; full_name: string }[]
  currentProfile?: Pick<Profile, 'id' | 'role'>
  creatorName?: string | null
  recipientsByEvent?: Record<string, string[]>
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

  let editInitial: EventFormInitialValues | undefined
  if (isEditingExisting && event) {
    editInitial = {
      title: event.title,
      startsAtLocal: instantToLocalInput(event.starts_at),
      endsAtLocal: instantToLocalInput(event.ends_at),
      visibility: event.visibility ?? 'private',
      recipientIds: recipientsByEvent[event.id] ?? [],
      ...(event.location ? { location: event.location } : {}),
      ...(event.description ? { description: event.description } : {}),
    }
  }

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
      canManage={canManage}
      {...(canManage ? {} : { disabledReason: CANNOT_MANAGE_REASON })}
    />
  ) : null

  return (
    <>
      <Drawer
        open={event !== null || creating}
        onClose={onClose}
        title={creating ? 'Nuevo evento' : (event?.title ?? 'Evento')}
        side="right"
        size="md"
        footer={footer}
      >
        {creating && createDraft && onCreate ? (
          <EventDrawerForm
            formId={formId}
            advisors={advisors}
            initial={{ startsAtLocal: `${createDraft.defaultDateKey}T09:00` }}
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
          <EventDrawerView event={event} creatorName={creatorName} />
        ) : null}
      </Drawer>
      {dialog}
    </>
  )
}
