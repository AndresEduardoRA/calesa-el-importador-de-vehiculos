'use client'

import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { useChatContext } from '../chat-provider'
import { ConversationListItem } from './conversation-list-item'
import type { ChatConversationListItem } from '@/features/chat/types'

/**
 * Cuerpo reactivo del listado: recibe `initialConversations` del server
 * (`getChatConversations()`, sin cambios) y lo actualiza suscribiéndose a
 * `onMessage` (contexto de `ChatProvider`, un solo canal para toda la
 * pantalla) — preview y no-leídos por conversación. La fila cruda de
 * `chat_messages` alcanza para esto (a diferencia del timeline, acá no
 * hace falta `sender_name`/`event`/`task` resueltos: la preview de una
 * ficha ya se conforma con el `kind`, ver `ConversationPreview` en
 * `conversation-list-item.tsx`).
 */
export function ConversationListLive({
  initialConversations,
  currentProfileId,
}: {
  initialConversations: ChatConversationListItem[]
  currentProfileId: string
}) {
  const { onMessage, openConversationId } = useChatContext()
  const [conversations, setConversations] = useState(initialConversations)

  useEffect(() => {
    return onMessage((message) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== message.conversation_id) {
            return c
          }
          const isOwn = message.sender_id === currentProfileId
          return {
            ...c,
            last_message_id: message.id,
            last_message_kind: message.kind,
            last_message_body: message.kind === 'text' ? message.body : null,
            last_message_sender_id: message.sender_id,
            last_message_created_at: message.created_at,
            last_activity_at: message.created_at,
            unread_count: isOwn ? c.unread_count : c.unread_count + 1,
          }
        }),
      )
    })
  }, [onMessage, currentProfileId])

  if (conversations.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-(--color-ink-faint)">
        <MessageCircle size={24} />
        No tenés conversaciones todavía.
      </div>
    )
  }

  return (
    <>
      {conversations.map((conversation) => (
        <ConversationListItem
          key={conversation.id}
          // La conversación abierta siempre se ve al día: es la misma que
          // `message-list.tsx` está marcando leída en paralelo, mostrar 0
          // acá es correcto por construcción y evita un segundo mecanismo
          // de sincronización solo para esto (las dos islas ya comparten
          // `openConversationId` por el mismo contexto).
          conversation={
            conversation.id === openConversationId
              ? { ...conversation, unread_count: 0 }
              : conversation
          }
          active={conversation.id === openConversationId}
        />
      ))}
    </>
  )
}
