import type { EventVisibility } from '@/types/database'

export interface ResolveChatEventVisibilityInput {
  isEveryone: boolean
  /** Miembros de la conversación, sin el creador. */
  conversationMemberIds: string[]
  /** Ids marcados por el creador — se asume ya validado como subconjunto de `conversationMemberIds`. */
  selectedMemberIds: string[]
}

export interface ResolveChatEventVisibilityResult {
  visibility: EventVisibility
  /** Solo no vacío cuando `visibility === 'selected'`. */
  recipientIds: string[]
}

/**
 * Traducción de la regla `visib` del prototipo (`docs/rediseno-v2/Chat
 * Interno.dc.html`, líneas 609-620) tal como quedó documentada en el
 * COMMENT de `chat_conversations.is_everyone`: `is_everyone && todos
 * marcados ? 'public' : seleccionados === 0 ? 'private' : 'selected'`. El
 * prototipo usa un umbral difuso (`seleccionados >= miembros.length - 1`) y
 * un id de conversación hardcodeado (`c.id === 'equipo'`); acá se
 * implementa la generalización del esquema (`is_everyone` + cobertura
 * exacta de miembros), no el prototipo al pie de la letra.
 *
 * Esta función es el origen de verdad TESTEADO de la forma de la regla. La
 * RPC que crea el evento (`create_chat_event`, migración
 * `20260904060000`) recalcula la misma forma en SQL en vez de llamar a
 * esto — no por duplicación gratuita: la RPC es invocable directo por
 * cualquier cliente vía PostgREST, así que no puede confiar en un
 * `visibility` que mandara el llamante (`'public'` evade cualquier chequeo
 * de destinatario en `"events: leer"`).
 */
export function resolveChatEventVisibility(
  input: ResolveChatEventVisibilityInput,
): ResolveChatEventVisibilityResult {
  const { isEveryone, conversationMemberIds, selectedMemberIds } = input
  const selectedSet = new Set(selectedMemberIds)
  const allMembersSelected =
    conversationMemberIds.length > 0 &&
    conversationMemberIds.every((id) => selectedSet.has(id))

  if (isEveryone && allMembersSelected) {
    return { visibility: 'public', recipientIds: [] }
  }
  if (selectedMemberIds.length === 0) {
    return { visibility: 'private', recipientIds: [] }
  }
  return { visibility: 'selected', recipientIds: selectedMemberIds }
}
