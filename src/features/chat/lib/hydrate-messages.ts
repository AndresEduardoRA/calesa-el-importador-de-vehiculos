import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChatMessage, Database, Profile, Task } from '@/types/database'
import type {
  ChatMessageEventRef,
  ChatMessageTaskRef,
  ChatMessageWithRefs,
} from '../types'

/**
 * Resuelve una tanda de `chat_messages` crudos a `ChatMessageWithRefs[]`
 * (ficha de evento/tarea + nombre del remitente), acotando las tres
 * consultas de seguimiento a los ids de ESA tanda — la regla de CLAUDE.md
 * de "acotar una query de seguimiento a los ids de una página ya paginada".
 * Puro respecto de I/O propio: recibe el cliente de Supabase (server o
 * browser, mismo tipo) para que `getChatMessages` (`server-only`, pagina
 * hacia atrás) y `fetchChatMessagesSince` (`.client.ts`, hacia adelante para
 * realtime) compartan esta lógica sin que ninguna importe a la otra a
 * través del límite servidor/cliente.
 */
export async function hydrateChatMessages(
  supabase: SupabaseClient<Database>,
  messages: ChatMessage[],
): Promise<ChatMessageWithRefs[]> {
  const eventIds = [
    ...new Set(messages.flatMap((m) => (m.event_id ? [m.event_id] : []))),
  ]
  const taskIds = [
    ...new Set(messages.flatMap((m) => (m.task_id ? [m.task_id] : []))),
  ]
  const senderIds = [...new Set(messages.map((m) => m.sender_id))]

  const [{ data: events }, { data: tasks }, { data: senders }] =
    await Promise.all([
      eventIds.length > 0
        ? supabase
            .from('events')
            .select(
              'id, title, description, starts_at, ends_at, location, status, visibility, created_by',
            )
            .in('id', eventIds)
            .returns<ChatMessageEventRef[]>()
        : Promise.resolve({ data: [] as ChatMessageEventRef[] }),
      taskIds.length > 0
        ? supabase
            .from('tasks')
            .select(
              'id, title, description, due_at, status, assignee_id, created_by',
            )
            .in('id', taskIds)
            .returns<
              Pick<
                Task,
                | 'id'
                | 'title'
                | 'description'
                | 'due_at'
                | 'status'
                | 'assignee_id'
                | 'created_by'
              >[]
            >()
        : Promise.resolve({
            data: [] as Pick<
              Task,
              | 'id'
              | 'title'
              | 'description'
              | 'due_at'
              | 'status'
              | 'assignee_id'
              | 'created_by'
            >[],
          }),
      senderIds.length > 0
        ? supabase
            .from('profiles')
            .select('id, full_name')
            .in('id', senderIds)
            .returns<Pick<Profile, 'id' | 'full_name'>[]>()
        : Promise.resolve({ data: [] as Pick<Profile, 'id' | 'full_name'>[] }),
    ])

  const taskRows = tasks ?? []
  const assigneeIds = [...new Set(taskRows.map((t) => t.assignee_id))]
  const { data: assignees } =
    assigneeIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', assigneeIds)
          .returns<Pick<Profile, 'id' | 'full_name'>[]>()
      : { data: [] as Pick<Profile, 'id' | 'full_name'>[] }

  const eventById = new Map((events ?? []).map((e) => [e.id, e]))
  const nameById = new Map((assignees ?? []).map((p) => [p.id, p.full_name]))
  const taskById = new Map<string, ChatMessageTaskRef>(
    taskRows.map((t) => [
      t.id,
      { ...t, assignee_name: nameById.get(t.assignee_id) ?? null },
    ]),
  )
  const senderNameById = new Map(
    (senders ?? []).map((p) => [p.id, p.full_name]),
  )

  return messages.map((m) => {
    const event = m.event_id != null ? eventById.get(m.event_id) : undefined
    const task = m.task_id != null ? taskById.get(m.task_id) : undefined

    return {
      ...m,
      sender_name: senderNameById.get(m.sender_id) ?? null,
      ...(event ? { event } : {}),
      ...(task ? { task } : {}),
    }
  })
}
