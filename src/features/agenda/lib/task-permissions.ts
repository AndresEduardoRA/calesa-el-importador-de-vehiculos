import type { FollowUpStatus, Profile, Task } from '@/types/database'

/**
 * Espeja el alcance real de "tasks: editar" (responsable o creador — sin
 * rama admin/owner, a propósito: el título de una tarea puede citar el
 * texto de un mensaje directo de chat). No es un límite de seguridad nuevo,
 * RLS lo sigue siendo — sirve para deshabilitar con motivo visible en vez de
 * dejar que la mutación falle en silencio. Gobierna título/notas/vencimiento
 * y completar/reabrir (las columnas del GRANT UPDATE); NO gobierna
 * reasignar — esa capacidad vive detrás de la RPC `reassign_task` y queda
 * fuera de alcance de esta pantalla, así que el formulario de edición
 * directamente no ofrece ningún campo de responsable.
 */
export function canManageTask(
  viewer: Pick<Profile, 'id'>,
  task: Pick<Task, 'assignee_id' | 'created_by'>,
): boolean {
  return viewer.id === task.assignee_id || viewer.id === task.created_by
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
