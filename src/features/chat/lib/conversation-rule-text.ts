import type { ChatConversationListItem } from '../types'
import {
  explainChatEventVisibility,
  resolveChatEventVisibility,
} from './event-visibility'

/**
 * Nota de regla al pie del panel de detalle (`act.reglaRol` del prototipo,
 * `docs/rediseno-v2/Chat Interno.dc.html:236`). NO reimplementa la regla de
 * visibilidad: para un grupo, arma el mismo input que
 * `chat-create-modal.tsx` usa por default (todos los miembros marcados,
 * `chat-create-modal.tsx:61-63`) y se lo pasa a
 * `resolveChatEventVisibility`/`explainChatEventVisibility` — las mismas
 * funciones que crean el evento de verdad. Un directo no pasa por ahí: con
 * exactamente dos personas, la regla siempre es "selected" con las dos, así
 * que alcanza un texto estático (y evita la frase "todos los miembros de
 * este grupo", que no tiene sentido para un directo).
 */
export function describeConversationEventRule(
  conversation: Pick<ChatConversationListItem, 'kind' | 'is_everyone'>,
  otherMemberIds: string[],
): string {
  if (conversation.kind === 'direct') {
    return 'Chat directo: un evento o tarea que crees acá queda visible para vos y la otra persona.'
  }

  const result = resolveChatEventVisibility({
    isEveryone: conversation.is_everyone,
    conversationMemberIds: otherMemberIds,
    selectedMemberIds: otherMemberIds,
  })
  return explainChatEventVisibility(result, otherMemberIds.length)
}
