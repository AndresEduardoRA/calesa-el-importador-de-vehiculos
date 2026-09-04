import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ChatConversationSummary } from '@/types/database'
import { getConversationDisplayName } from '../lib/conversation-display'
import type { ChatConversationListItem } from '../types'

/**
 * "Mis conversaciones" para el sidebar: una fila por conversación, ya
 * acotada a la membresía de auth.uid() por la RLS de `chat_conversations`
 * (la vista es `security_invoker`). No pagina — es el conjunto completo,
 * ver el razonamiento en `chat_conversation_summaries` sobre por qué esto
 * es la excepción de "vista pre-agregada" y no un caso de acotar ids de
 * página.
 */
export async function getChatConversations(): Promise<
  ChatConversationListItem[]
> {
  const supabase = await createClient()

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

/**
 * Total de no-leídos de auth.uid(), para el badge del sidebar — se lee en
 * cada página del dashboard, no solo en `/chat`. A propósito NO usa
 * `getChatConversations()`/`chat_conversation_summaries`: esa vista trae
 * cuatro LATERAL por conversación (contraparte, último mensaje, membresía,
 * no-leídos) para armar el listado completo; el badge solo necesita un
 * entero, así que usa `chat_unread_total()` (RPC, `20260904100000`), que
 * calcula SOLO el no-leído, en una sola fila.
 */
export async function getChatUnreadTotal(): Promise<number> {
  const supabase = await createClient()
  const { data } = await supabase.rpc('chat_unread_total')
  return data ?? 0
}
