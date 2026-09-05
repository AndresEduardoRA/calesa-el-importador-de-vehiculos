import { createClient } from '@/lib/supabase/client'
import type { ChatConversationSummary, ChatMessage } from '@/types/database'
import { hydrateChatMessages } from '../lib/hydrate-messages'
import { getConversationDisplayName } from '../lib/conversation-display'
import { DEFAULT_MESSAGE_LIMIT } from '../lib/constants'
import type {
  ChatConversationListItem,
  ChatConversationMemberOption,
  ChatMessageWithRefs,
} from '../types'

/**
 * Único canal de chat: `chat_messages` completo, sin `filter` — a
 * diferencia de `notifications-bell` (que filtra por `recipient_id`),
 * `chat_messages` no tiene una columna de membresía para filtrar
 * server-side; la RLS (`is_chat_member`) ya acota qué llega a cada
 * suscriptor (`supabase/migrations/20260904010000_chat_interno.sql` §11).
 * `UPDATE` cubre el borrado suave, que llega como update con la fila
 * completa por el mismo motivo documentado ahí.
 */
export function subscribeToChatMessages(
  onChange: (message: ChatMessage) => void,
): () => void {
  const supabase = createClient()
  let cancelled = false
  let channel: ReturnType<typeof supabase.channel> | null = null

  // El join del canal tiene que salir YA con el JWT de la sesión: sin
  // esperar `getSession()`, el socket se conecta con el token por defecto
  // del cliente recién creado y la policy de RLS de `chat_messages` (que
  // corre por suscriptor) rechaza cada cambio con 401 -- persistente, no
  // una carrera que se resuelve sola con el tiempo.
  supabase.auth.getSession().then(({ data: { session } }) => {
    if (cancelled) {
      return
    }
    if (session) {
      supabase.realtime.setAuth(session.access_token)
    }
    channel = supabase
      .channel('chat-messages')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => onChange(payload.new as ChatMessage),
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'chat_messages' },
        (payload) => onChange(payload.new as ChatMessage),
      )
      .subscribe()
  })

  return () => {
    cancelled = true
    if (channel) {
      supabase.removeChannel(channel)
    }
  }
}

/** Mismo RPC que el servidor (`chat_unread_total()`) — ver `chat-conversations.ts`. */
export async function getChatUnreadTotalClient(): Promise<number> {
  const supabase = createClient()
  const { data } = await supabase.rpc('chat_unread_total')
  return data ?? 0
}

/**
 * Gemela de `getChatMessages`, pero hacia adelante (`created_at >` un
 * cursor, no `<`) y contra el cliente browser: es lo que hidrata un
 * `postgres_changes` de `chat_messages`, que solo trae columnas de la
 * tabla (`sender_id`, `event_id`, `task_id`), nunca `sender_name`/`event`/
 * `task` resueltos. Se usa para traer "lo nuevo" de la conversación
 * abierta, nunca para paginar hacia atrás.
 */
export async function fetchChatMessagesSince(
  conversationId: string,
  afterCreatedAt: string,
): Promise<ChatMessageWithRefs[]> {
  const supabase = createClient()

  const { data } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .is('deleted_at', null)
    .gt('created_at', afterCreatedAt)
    .order('created_at', { ascending: true })
    .returns<ChatMessage[]>()

  return hydrateChatMessages(supabase, data ?? [])
}

/**
 * Las cuatro que siguen son gemelas client-side de las `server-only` de
 * `chat-conversations.ts`/`chat-messages.ts`, para el widget flotante: vive
 * en `(dashboard)/layout.tsx`, que no se puede re-renderizar en el
 * servidor cada vez que alguien elige una conversación desde otra página —
 * el fetch on-demand tiene que salir del browser, con la misma RLS.
 */

/** Gemela de `getChatConversations()`. */
export async function getChatConversationsClient(): Promise<
  ChatConversationListItem[]
> {
  const supabase = createClient()

  const { data } = await supabase
    .from('chat_conversation_summaries')
    .select('*')
    .order('last_activity_at', { ascending: false })
    .returns<ChatConversationSummary[]>()

  return (data ?? []).map((row) => ({
    ...row,
    display_name: getConversationDisplayName(row),
  }))
}

/** Gemela de `getChatConversationCandidates()`. */
export async function getChatConversationCandidatesClient(
  excludeProfileId: string,
): Promise<ChatConversationMemberOption[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('is_active', true)
    .eq('is_blocked', false)
    .neq('id', excludeProfileId)
    .order('full_name')
    .returns<ChatConversationMemberOption[]>()

  return data ?? []
}

interface ChatConversationMemberRow {
  member_id: string
  profiles: { full_name: string } | null
}

/** Gemela de `getChatConversationMembers()` — mismo motivo para no filtrar bloqueados. */
export async function getChatConversationMembersClient(
  conversationId: string,
  excludeProfileId: string,
): Promise<ChatConversationMemberOption[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('chat_conversation_members')
    .select('member_id, profiles(full_name)')
    .eq('conversation_id', conversationId)
    .neq('member_id', excludeProfileId)
    .returns<ChatConversationMemberRow[]>()

  return (data ?? []).map((row) => ({
    id: row.member_id,
    full_name: row.profiles?.full_name ?? 'Usuario eliminado',
  }))
}

/** Gemela de `getChatMessages()` — sin `beforeCreatedAt`, el widget no pagina hacia atrás (tampoco lo hace hoy `/chat`). */
export async function getChatMessagesClient(
  conversationId: string,
  limit = DEFAULT_MESSAGE_LIMIT,
): Promise<ChatMessageWithRefs[]> {
  const supabase = createClient()

  const { data } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit)
    .returns<ChatMessage[]>()

  const messages = (data ?? []).slice().reverse()
  return hydrateChatMessages(supabase, messages)
}
