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

/** Tipo de cambio que trae `postgres_changes` para `chat_messages`. */
export type ChatMessageChangeType = 'INSERT' | 'UPDATE'

/**
 * Único canal de chat: `chat_messages` completo, sin `filter` — a
 * diferencia de `notifications-bell` (que filtra por `recipient_id`),
 * `chat_messages` no tiene una columna de membresía para filtrar
 * server-side; la RLS (`is_chat_member`) ya acota qué llega a cada
 * suscriptor (`supabase/migrations/20260904010000_chat_interno.sql` §11).
 *
 * `UPDATE` NO se usa como fuente de datos, igual que `INSERT`: es la señal
 * de "esta fila cambió, volvé a consultarla bajo tu propia RLS". Desde
 * `20260908140000` esa señal cubre además el estado de las fichas de
 * evento/tarea — un trigger marca el `chat_messages` que ancla la ficha
 * cuando cambia el `events`/`tasks` que muestra, para no tener que publicar
 * esas dos tablas (cuyo reparto por RLS es mucho más ancho que la
 * conversación; ver el encabezado de esa migración y DECISIONES.md).
 *
 * **Corrección**: el comentario anterior decía que el `UPDATE` cubría el
 * borrado suave. No lo cubre, y no puede.
 * `realtime.build_prepared_statement_sql` arma por suscriptor un
 * `select exists(select 1 from <tabla> where <pk> = <valor>)` contra la
 * tabla real, y "chat_messages: leer" exige `deleted_at IS NULL`: una fila
 * recién borrada en suave no la ve nadie, así que ese cambio no se despacha
 * a ningún suscriptor (verificado contra la base local). Lo que sí llega de
 * un `UPDATE` es todo lo que deja la fila legible: una edición de `body` y
 * la señal de ficha de arriba.
 *
 * `onResync` se llama cuando el canal vuelve a `SUBSCRIBED` DESPUÉS del
 * primer join — es decir, tras una reconexión. `postgres_changes` no tiene
 * replay: lo que pasó mientras el socket estaba caído se perdió, así que sin
 * este aviso el hilo quedaba viejo hasta un refresh manual.
 */
export function subscribeToChatMessages(
  onChange: (message: ChatMessage, type: ChatMessageChangeType) => void,
  onResync?: () => void,
): () => void {
  const supabase = createClient()
  let cancelled = false
  let channel: ReturnType<typeof supabase.channel> | null = null
  let joinedOnce = false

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
        (payload) => onChange(payload.new as ChatMessage, 'INSERT'),
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'chat_messages' },
        (payload) => onChange(payload.new as ChatMessage, 'UPDATE'),
      )
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') {
          return
        }
        if (joinedOnce) {
          onResync?.()
        }
        joinedOnce = true
      })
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
 * Re-lee e hidrata un conjunto puntual de mensajes YA en pantalla. Es el
 * "dato" que sigue a la señal de `subscribeToChatMessages`: un
 * `postgres_changes` de `UPDATE` avisa que una fila cambió (o que cambió la
 * ficha de evento/tarea que ancla, vía el trigger de `20260908140000`), y
 * esto trae el estado nuevo bajo la RLS de QUIEN MIRA — nunca se renderiza
 * el payload de realtime.
 *
 * Acotada por construcción a los ids de lo que ya está en la lista (la regla
 * de CLAUDE.md de acotar una query de seguimiento a los ids de una página ya
 * paginada): quien llama junta los ids de su propio estado, no arma un `.in()`
 * a partir de una lista que nunca tuvo cota.
 *
 * Un id que no vuelve (borrado suave del mensaje entre la señal y esta
 * consulta) simplemente no aparece en el resultado; quien llama deja su copia
 * como estaba en vez de inventar un hueco.
 */
export async function fetchChatMessagesByIds(
  ids: string[],
): Promise<ChatMessageWithRefs[]> {
  if (ids.length === 0) {
    return []
  }
  const supabase = createClient()

  const { data } = await supabase
    .from('chat_messages')
    .select('*')
    .in('id', ids)
    .is('deleted_at', null)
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
