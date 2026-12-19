import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ChatMessage } from '@/types/database'
import { hydrateChatMessages } from '../lib/hydrate-messages'
import { DEFAULT_MESSAGE_LIMIT, MAX_AGENDA_ITEMS } from '../lib/constants'
import type { ChatMessageWithRefs } from '../types'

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
 * acotadas a los ids de ESTA página — la regla de .claude/rules/datos.md de "acotar una
 * query de seguimiento a los ids de una página ya paginada", mismo idioma
 * que `logistica/queries/logistics-vehicles-list.ts` con sus ids de página.
 */
export async function getChatMessages(
  conversationId: string,
  opts: GetChatMessagesOptions = {},
): Promise<ChatMessageWithRefs[]> {
  const supabase = await createClient()
  const limit = opts.limit ?? DEFAULT_MESSAGE_LIMIT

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
  const messages = (data ?? []).slice().reverse()

  return hydrateChatMessages(supabase, messages)
}

/**
 * Eventos/tareas de una conversación, para el panel de detalle — reusa
 * `hydrateChatMessages` (mismo helper que `getChatMessages`) en vez de
 * reimplementar la resolución de fichas. `.eq('conversation_id', …)` ya
 * acota a UNA conversación, así que `.limit(MAX_AGENDA_ITEMS)` es un tope
 * defensivo, no la paginación por ids que prohíbe .claude/rules/datos.md.
 *
 * Descarta las entradas donde ni `.event` ni `.task` resolvieron: eso pasa
 * cuando `can_access_event`/`can_access_task` ya no habilita a quien mira
 * (por ejemplo, un evento que era público y volvió a privado) — el mensaje
 * sigue existiendo pero no hay nada que mostrar, igual que decide
 * `MessageCard` para ese mismo caso. En el hilo tiene sentido dejar el
 * placeholder ("ya no tenés acceso"); en un panel-resumen, omitirlo.
 */
export async function getChatConversationAgendaItems(
  conversationId: string,
): Promise<ChatMessageWithRefs[]> {
  const supabase = await createClient()

  const { data } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .in('kind', ['event', 'task'])
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(MAX_AGENDA_ITEMS)
    .returns<ChatMessage[]>()

  const hydrated = await hydrateChatMessages(supabase, data ?? [])
  return hydrated.filter((m) => m.event != null || m.task != null)
}
