import type { EventRow, Profile, Task } from '@/types/database'

/**
 * Espeja las 4 ramas NO-chat de `can_see_event_directly` (SQL) — la misma
 * regla que filtra `events_agenda`, la vista que decide qué evento entra en
 * la agenda personal de alguien. Deliberadamente excluye la 5ª rama
 * (`can_access_event`, "soy miembro de la conversación que trae la ficha"):
 * esa es la que permite LEER la ficha en el chat sin que el evento aparezca
 * en `/agenda` para quien no es destinatario — ver el README de `agenda`,
 * sección "Quién ve un evento".
 *
 * `isRecipient` se resuelve aparte (RPC `is_event_recipient`, ver
 * `queries/event-recipients.client.ts`) solo para el caso ambiguo
 * (`visibility === 'selected'`) — evita pedirlo siempre.
 */
export function isEventInPersonalAgenda(
  viewer: Pick<Profile, 'id' | 'role'>,
  event: Pick<EventRow, 'created_by' | 'visibility'>,
  isRecipient: boolean,
): boolean {
  if (event.created_by === viewer.id) {
    return true
  }
  if (viewer.role === 'admin' || viewer.role === 'owner') {
    return true
  }
  if (event.visibility === 'public') {
    return true
  }
  if (event.visibility === 'selected') {
    return isRecipient
  }
  return false
}

/**
 * Espeja el filtro real de `getAgendaTasksData` (`assignee_id`/`created_by`
 * del viewer, `due_at` no nulo — una tarea sin vencimiento no tiene dónde
 * ubicarse en el calendario). Deliberadamente no mira `can_access_task`
 * (miembro de la conversación): esa rama da lectura por chat, no un lugar
 * en la agenda personal de nadie más que responsable/creador.
 */
export function isTaskInPersonalAgenda(
  viewer: Pick<Profile, 'id'>,
  task: Pick<Task, 'assignee_id' | 'created_by' | 'due_at'>,
): boolean {
  return (
    task.due_at != null &&
    (task.assignee_id === viewer.id || task.created_by === viewer.id)
  )
}
