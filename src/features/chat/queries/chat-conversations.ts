import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ChatConversationSummary } from '@/types/database'
import { getConversationDisplayName } from '../lib/conversation-display'
import type {
  ChatConversationListItem,
  ChatConversationMemberOption,
  ChatConversationRosterMember,
} from '../types'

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

interface ChatConversationMemberRow {
  member_id: string
  profiles: { full_name: string } | null
}

/**
 * Roster de una conversación (id + nombre), sin quien la pide — lo que
 * necesita el modal de "crear evento/tarea desde el chat" para el checklist
 * de destinatarios/asignado y para alimentar `resolveChatEventVisibility`.
 * Conjunto chico (los miembros de UNA conversación, nunca más que un
 * puñado), permitido por la misma RLS que ya usa el `counterpart` de
 * `chat_conversation_summaries` (`chat_conversation_members: leer` acepta
 * `is_chat_member(conversation_id)`).
 *
 * A PROPÓSITO NO filtra `is_blocked` (a diferencia del picker de
 * destinatarios de agenda, `agenda-calendar.ts`): `create_chat_event`
 * (`20260904060000:170-173`) arma `v_member_ids` con TODOS los miembros de
 * la conversación, bloqueados incluidos, y "todos marcados" (el umbral de
 * `is_everyone` → `public`) se mide contra ese conjunto completo. Si este
 * roster excluyera a un miembro bloqueado, el checklist nunca podría
 * marcarlos a "todos" de verdad — un grupo con un miembro bloqueado jamás
 * llegaría a `public` por más que se marque cada checkbox visible, y la
 * vista previa de `resolveChatEventVisibility` mentiría (mostraría el texto
 * de "todo el equipo" con un roster que en realidad es un miembro menos que
 * el que usa la RPC). Encontrado corriendo la verificación de este mismo
 * prompt, no leyendo el código — ver ESTADO.md.
 */
export async function getChatConversationMembers(
  conversationId: string,
  excludeProfileId: string,
): Promise<ChatConversationMemberOption[]> {
  const supabase = await createClient()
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

/**
 * Candidatos para empezar un directo o armar un grupo nuevo — todo
 * `profiles` activo y no bloqueado, sin el propio usuario. Mismo criterio
 * que el picker de destinatarios de agenda
 * (`agenda/queries/agenda-calendar.ts#getAgendaCalendarData`), y a
 * propósito DISTINTO de `getChatConversationMembers` (que preserva
 * membresía ya existente y por eso no filtra bloqueados): acá no hay nada
 * que preservar, y no tiene sentido invitar a una conversación nueva a
 * alguien que no puede participar ahora (bloqueado) o que ya no trabaja acá
 * (inactivo).
 */
export async function getChatConversationCandidates(
  excludeProfileId: string,
): Promise<ChatConversationMemberOption[]> {
  const supabase = await createClient()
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

interface ChatConversationRosterRow {
  member_id: string
  profiles: Pick<
    ChatConversationRosterMember,
    'full_name' | 'role' | 'is_blocked' | 'is_active'
  > | null
}

/**
 * Roster completo para el panel de detalle de la conversación — a
 * diferencia de `getChatConversationMembers`, NO excluye a quien pide (el
 * panel se muestra a sí mismo en la lista, igual que el prototipo) y trae
 * rol + estado para poder mostrar a un bloqueado/dado de baja como tal.
 * Sin filtrar `is_blocked`/`is_active`, mismo criterio ya documentado en
 * `getChatConversationMembers` y en `createEveryoneConversation`: preservar
 * la membresía real de "Equipo completo" (bloqueado y dado de baja
 * incluidos a propósito), no adivinar en contra de ese precedente.
 */
export async function getChatConversationRoster(
  conversationId: string,
): Promise<ChatConversationRosterMember[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('chat_conversation_members')
    .select('member_id, profiles(full_name, role, is_blocked, is_active)')
    .eq('conversation_id', conversationId)
    .returns<ChatConversationRosterRow[]>()

  return (data ?? [])
    .map((row) => {
      // `profiles` no debería ser null (member_id es NOT NULL REFERENCES
      // profiles), pero el tipo generado por el join lo deja abierto —
      // mismo caso que `getConversationDisplayName` con `counterpart_name`.
      const p = row.profiles
      return {
        id: row.member_id,
        full_name: p?.full_name ?? 'Usuario eliminado',
        role: p?.role ?? 'advisor',
        is_blocked: p?.is_blocked ?? false,
        is_active: p?.is_active ?? false,
      }
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
}
