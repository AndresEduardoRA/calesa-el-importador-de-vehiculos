import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ChatMessage, Profile, Task } from '@/types/database'
import type {
  ChatMessageEventRef,
  ChatMessageTaskRef,
  ChatMessageWithRefs,
} from '../types'

const DEFAULT_LIMIT = 30

export interface GetChatMessagesOptions {
  limit?: number
  /** Cursor: trae mensajes anteriores a este timestamp (paginación hacia atrás). */
  beforeCreatedAt?: string
}

/**
 * Página de mensajes de una conversación, con las fichas de evento/tarea y
 * el nombre del remitente ya resueltos. Cursor por `created_at` (no
 * `range()` por offset como `notificaciones`): un chat recibe mensajes
 * nuevos todo el tiempo, y con offset las filas se corren bajo los pies de
 * la paginación; el corte por timestamp no tiene ese problema.
 *
 * Las tres consultas de seguimiento (`events`, `tasks`, `profiles`) están
 * acotadas a los ids de ESTA página — la regla de CLAUDE.md de "acotar una
 * query de seguimiento a los ids de una página ya paginada", mismo idioma
 * que `logistica/queries/operations-board.ts` con `vehicleIds`/`leadIds`.
 */
export async function getChatMessages(
  conversationId: string,
  opts: GetChatMessagesOptions = {},
): Promise<ChatMessageWithRefs[]> {
  const supabase = await createClient()
  const limit = opts.limit ?? DEFAULT_LIMIT

  let query = supabase
    .from('chat_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (opts.beforeCreatedAt != null) {
    query = query.lt('created_at', opts.beforeCreatedAt)
  }

  const { data } = await query.returns<ChatMessage[]>()
  const messages = data ?? []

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
              'id, title, starts_at, ends_at, location, status, visibility',
            )
            .in('id', eventIds)
            .returns<ChatMessageEventRef[]>()
        : Promise.resolve({ data: [] as ChatMessageEventRef[] }),
      taskIds.length > 0
        ? supabase
            .from('tasks')
            .select('id, title, due_at, status, assignee_id')
            .in('id', taskIds)
            .returns<
              Pick<Task, 'id' | 'title' | 'due_at' | 'status' | 'assignee_id'>[]
            >()
        : Promise.resolve({
            data: [] as Pick<
              Task,
              'id' | 'title' | 'due_at' | 'status' | 'assignee_id'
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

  return messages
    .slice()
    .reverse()
    .map((m) => {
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
