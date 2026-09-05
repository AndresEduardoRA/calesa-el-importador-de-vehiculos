import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ChatMessage } from '@/types/database'
import { hydrateChatMessages } from '../lib/hydrate-messages'
import { DEFAULT_MESSAGE_LIMIT } from '../lib/constants'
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
 * acotadas a los ids de ESTA página — la regla de CLAUDE.md de "acotar una
 * query de seguimiento a los ids de una página ya paginada", mismo idioma
 * que `logistica/queries/operations-board.ts` con `vehicleIds`/`leadIds`.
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
