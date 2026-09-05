'use client'

import { useId, useState } from 'react'
import { Drawer } from '@/components/ui/drawer'
import { instantToLocalInput } from '@/lib/dates'
import { canManageTask } from '@/features/agenda/lib/task-permissions'
import {
  resolveTaskVisualStatus,
  TASK_STATUS_TREATMENT,
} from '@/features/agenda/lib/task-status'
import type { ActionResult } from '@/features/agenda/types'
import type { TaskFormInitialValues } from '@/features/agenda/components/agenda-parts/task-form-fields'
import type { FollowUpStatus, Profile } from '@/types/database'
import { TaskActionsRow } from './task-actions-row'
import { TaskDrawerForm } from './task-drawer-form'
import { TaskDrawerView, type TaskQuickDrawerTask } from './task-drawer-view'

const CANNOT_MANAGE_REASON =
  'Solo el responsable o quien creó la tarea puede modificarla.'

/**
 * Shell del drawer de tarea — mismo patrón exacto que `EventQuickDrawer`
 * (decide vista/edición/alta, resetea `editing` al cambiar de tarea durante
 * el render), contenido mucho más simple: sin `useConfirm()` (no hay
 * borrar), sin duplicar, sin destinatarios/visibilidad (una tarea no tiene
 * ninguno de los dos conceptos).
 */
export function TaskQuickDrawer({
  task,
  createDraft = null,
  onClose,
  onStatus,
  onCreate,
  onUpdate,
  advisors = [],
  currentProfile,
  canAccessViaChat = false,
  assigneeName = null,
  creatorName = null,
  conversationId = null,
  nowISO,
  viewExtra,
}: {
  task: TaskQuickDrawerTask | null
  createDraft?: { defaultDateKey: string } | null
  onClose: () => void
  onStatus: (id: string, status: FollowUpStatus) => Promise<ActionResult>
  onCreate?: (fd: FormData) => Promise<ActionResult>
  onUpdate?: (id: string, fd: FormData) => Promise<ActionResult>
  advisors?: { id: string; full_name: string }[]
  /**
   * Requerido a propósito, a diferencia de `EventQuickDrawer`: acá no hay
   * ningún consumidor de "solo ver" que necesite el gate desactivado por
   * completo (los dos consumidores de este componente, `/agenda` y el
   * drawer de ficha del chat, siempre saben quién mira). Que esta prop
   * falte no puede volver a ser la forma de pedir "no gatees" — ver
   * `canAccessViaChat`.
   */
  currentProfile: Pick<Profile, 'id'>
  /**
   * La tercera rama de `"tasks: editar"` (`can_access_task`), que
   * `canManageTask` no puede recalcular por sí sola — ver su JSDoc.
   * Default `false`: si un consumidor futuro la omite, el resultado es más
   * restrictivo que la RLS real, nunca más permisivo.
   */
  canAccessViaChat?: boolean
  assigneeName?: string | null
  creatorName?: string | null
  conversationId?: string | null
  /** Reloj vivo (`useNow()`) — decide si la tarea vista se muestra vencida. */
  nowISO: string
  /** Contenido extra tras `TaskDrawerView` en modo vista (p. ej. "Ver en agenda" desde el chat). Ausente en `/agenda`. */
  viewExtra?: React.ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const formId = useId()

  // Volver a modo vista cada vez que cambia (o se cierra) la tarea abierta —
  // mismo criterio que EventQuickDrawer: ajuste durante el render, no en un
  // efecto, para evitar el re-render en cascada de un setState síncrono
  // dentro de useEffect.
  const [trackedTaskId, setTrackedTaskId] = useState(task?.id)
  if (task?.id !== trackedTaskId) {
    setTrackedTaskId(task?.id)
    setEditing(false)
  }

  const creating = createDraft != null && !!onCreate
  const isEditingExisting = task != null && editing && !!onUpdate
  const isViewing = task != null && !creating && !isEditingExisting

  const canManage = task
    ? canManageTask(currentProfile, task, canAccessViaChat)
    : true

  const editInitial: TaskFormInitialValues | undefined =
    isEditingExisting && task
      ? {
          title: task.title,
          dueAtLocal: instantToLocalInput(task.due_at),
          ...(task.description ? { description: task.description } : {}),
        }
      : undefined

  const title = creating ? (
    'Nueva tarea'
  ) : isEditingExisting ? (
    'Editar tarea'
  ) : (
    <span
      style={
        task?.status === 'cancelled'
          ? { textDecoration: 'line-through' }
          : undefined
      }
    >
      {task?.title ?? 'Tarea'}
    </span>
  )

  const viewingStatusTokens =
    isViewing && task
      ? TASK_STATUS_TREATMENT[resolveTaskVisualStatus(task, nowISO)]
      : null

  const headerExtra = viewingStatusTokens && (
    <span
      className="rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold"
      style={{
        background: viewingStatusTokens.bg,
        color: viewingStatusTokens.fg,
      }}
    >
      {viewingStatusTokens.label}
    </span>
  )

  const footer = creating ? (
    <div className="flex gap-2">
      <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
        Cancelar
      </button>
      <button type="submit" form={formId} className="btn btn-copper btn-sm">
        Crear tarea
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
  ) : isViewing && task ? (
    <TaskActionsRow
      id={task.id}
      status={task.status}
      onStatus={onStatus}
      {...(onUpdate ? { onEdit: () => setEditing(true) } : {})}
      canManage={canManage}
      {...(canManage ? {} : { disabledReason: CANNOT_MANAGE_REASON })}
    />
  ) : null

  return (
    <Drawer
      open={task !== null || creating}
      onClose={onClose}
      title={title}
      headerExtra={headerExtra || undefined}
      side="right"
      size="md"
      footer={footer}
    >
      {creating && createDraft && onCreate ? (
        <TaskDrawerForm
          formId={formId}
          mode="create"
          advisors={advisors}
          initial={{ dueAtLocal: `${createDraft.defaultDateKey}T09:00` }}
          onSubmit={onCreate}
          onSaved={onClose}
        />
      ) : isEditingExisting && task && onUpdate ? (
        <TaskDrawerForm
          formId={formId}
          mode="edit"
          advisors={advisors}
          {...(editInitial ? { initial: editInitial } : {})}
          onSubmit={(fd) => onUpdate(task.id, fd)}
          onSaved={() => setEditing(false)}
        />
      ) : isViewing && task ? (
        <>
          <TaskDrawerView
            task={task}
            assigneeName={assigneeName}
            creatorName={creatorName}
            conversationId={conversationId}
          />
          {viewExtra}
        </>
      ) : null}
    </Drawer>
  )
}
