import type { FollowUpStatus, Profile, Task } from '@/types/database'

/**
 * Espeja las TRES ramas reales de `"tasks: editar"` (`assignee_id =
 * auth.uid() OR created_by = auth.uid() OR can_access_task(id)`, sin rama
 * admin/owner — a propósito, el título de una tarea puede citar el texto de
 * un mensaje directo de chat). No es un límite de seguridad nuevo, RLS lo
 * sigue siendo — sirve para deshabilitar con motivo visible en vez de dejar
 * que la mutación falle en silencio. Gobierna título/notas/vencimiento y
 * completar/reabrir (las columnas del GRANT UPDATE); NO gobierna reasignar
 * — esa capacidad vive detrás de la RPC `reassign_task` y queda fuera de
 * alcance de esta pantalla, así que el formulario de edición directamente
 * no ofrece ningún campo de responsable.
 *
 * `canAccessViaChat` es la tercera rama (`can_access_task(id)`), y es un
 * parámetro que el CALLER certifica, no algo que esta función pueda
 * recalcular: depende de membresía de conversación y de quién posteó la
 * ficha, datos que no vienen en `task`. Default `false` — correcto para
 * quien nunca alcanza una tarea por chat (`/agenda`, cuyas tareas siempre
 * llegan acotadas a `assignee_id`/`created_by`, ver `getAgendaTasksData`).
 * Quien sí necesita afirmar `true` (`ChatFichaDrawer`) lo hace apoyado en
 * que `"tasks: leer"` tiene las MISMAS tres ramas: si la tarea resolvió con
 * datos para ese viewer y no es responsable ni creador, la única rama que
 * pudo haberla dejado pasar es esta — ver
 * `task-permissions.sql-parity.test.ts`, que fija esa equivalencia contra
 * la RLS real para que no se reabra en silencio.
 */
export function canManageTask(
  viewer: Pick<Profile, 'id'>,
  task: Pick<Task, 'assignee_id' | 'created_by'>,
  canAccessViaChat = false,
): boolean {
  return (
    viewer.id === task.assignee_id ||
    viewer.id === task.created_by ||
    canAccessViaChat
  )
}

export interface TaskStatusAction {
  target: FollowUpStatus
  label: string
}

/**
 * Una sola acción de estado (sin menú: a diferencia de eventos, una tarea no
 * ofrece "cancelar" desde esta pantalla — no lo pidió el alcance). pending →
 * marcar hecha; completed/cancelled → reabrir. `cancelled` no tiene hoy
 * ningún camino de escritura que lo produzca, pero el tipo se mantiene
 * exhaustivo sobre `FollowUpStatus` (mismo enum que reusa `tasks.status`).
 */
export function resolveTaskStatusActions(
  status: FollowUpStatus,
): TaskStatusAction {
  return status === 'pending'
    ? { target: 'completed', label: 'Marcar hecha' }
    : { target: 'pending', label: 'Reabrir tarea' }
}
