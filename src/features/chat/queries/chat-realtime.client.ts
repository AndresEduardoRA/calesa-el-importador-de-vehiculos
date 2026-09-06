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
 * Ventana de mensajes alrededor de uno puntual — lo que resuelve "tocar una
 * cita salta al mensaje citado" cuando ese mensaje no está en lo ya cargado.
 * No existe hoy ninguna paginación "cargar anteriores" en la UI (`/chat` no
 * llama nunca `getChatMessages` con `beforeCreatedAt`), así que esto no
 * reusa un mecanismo existente, es la primera pieza de ese tipo.
 *
 * Mismo estilo cursor por `created_at` que el resto del archivo, sin offset:
 * `radius` mensajes antes del ancla + el ancla y hasta `radius` después, en
 * dos queries en paralelo acotadas a `conversationId`. `[]` si el ancla ya
 * no es accesible (borrado suave entre que se resolvió la cita y el click) —
 * quien llama debe tratarlo como "ese mensaje ya no está disponible", no
 * como lista vacía de verdad.
 */
export async function fetchChatMessagesAround(
  conversationId: string,
  anchorMessageId: string,
  radius = 15,
): Promise<ChatMessageWithRefs[]> {
  const supabase = createClient()

  const { data: anchor } = await supabase
    .from('chat_messages')
    .select('created_at')
    .eq('id', anchorMessageId)
    .is('deleted_at', null)
    .maybeSingle()
  if (!anchor) {
    return []
  }

  const [{ data: before }, { data: fromAnchor }] = await Promise.all([
    supabase
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .is('deleted_at', null)
      .lt('created_at', anchor.created_at)
      .order('created_at', { ascending: false })
      .limit(radius)
      .returns<ChatMessage[]>(),
    supabase
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .is('deleted_at', null)
      .gte('created_at', anchor.created_at)
      .order('created_at', { ascending: true })
      .limit(radius + 1)
      .returns<ChatMessage[]>(),
  ])

  const merged = [...(before ?? []).slice().reverse(), ...(fromAnchor ?? [])]
  return hydrateChatMessages(supabase, merged)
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
