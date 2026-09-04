import { createClient } from '@/lib/supabase/client'
import type { ChatMessage } from '@/types/database'
import { hydrateChatMessages } from '../lib/hydrate-messages'
import type { ChatMessageWithRefs } from '../types'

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
