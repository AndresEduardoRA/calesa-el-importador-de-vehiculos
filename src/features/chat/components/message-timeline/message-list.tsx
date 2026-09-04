'use client'

import { useEffect, useRef, useState } from 'react'
import { useChatContext } from '../chat-provider'
import { fetchChatMessagesSince } from '@/features/chat/queries/chat-realtime.client'
import { MessageBubble } from './message-bubble'
import { MessageComposer } from './message-composer'
import type {
  ChatConversationListItem,
  ChatMessageWithRefs,
} from '@/features/chat/types'

/**
 * Cuerpo reactivo de la conversación: mensajes + composer. Reemplaza el
 * `.map` que antes vivía en `message-timeline.tsx` — ese archivo sigue
 * siendo servidor (header, estado vacío), esto es lo que necesita realtime.
 *
 * `onMessage` (contexto de `ChatProvider`) entrega la fila cruda de
 * `chat_messages` — sin `sender_name`/`event`/`task` resueltos. En vez de
 * insertarla tal cual, se usa como señal de "hay algo nuevo" para pedir
 * `fetchChatMessagesSince` (hidratada, acotada a lo que falta) — cubre por
 * igual un mensaje ajeno y el propio (el `INSERT` de `sendTextMessage`
 * también vuelve por acá).
 */
export function MessageList({
  conversation,
  initialMessages,
  currentProfileId,
}: {
  conversation: ChatConversationListItem
  initialMessages: ChatMessageWithRefs[]
  currentProfileId: string
}) {
  const { onMessage, markRead } = useChatContext()
  const [messages, setMessages] = useState(initialMessages)
  const isGroup = conversation.kind === 'group'
  const conversationId = conversation.id
  const scrollRef = useRef<HTMLDivElement>(null)
  const latestCreatedAtRef = useRef(
    messages.at(-1)?.created_at ?? conversation.created_at,
  )

  useEffect(() => {
    if (conversation.unread_count > 0) {
      void markRead(conversationId)
    }
    // Deliberadamente `[]`: marca leído una vez al abrir esta conversación.
    // Un cambio de conversación remonta este componente entero (navegación
    // de página completa), no hace falta repetir el efecto por eso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    return onMessage((message) => {
      if (message.conversation_id !== conversationId) {
        return
      }
      fetchChatMessagesSince(conversationId, latestCreatedAtRef.current).then(
        (fresh) => {
          if (fresh.length === 0) {
            return
          }
          setMessages((prev) => {
            const known = new Set(prev.map((m) => m.id))
            const toAdd = fresh.filter((m) => !known.has(m.id))
            return toAdd.length > 0 ? [...prev, ...toAdd] : prev
          })
          latestCreatedAtRef.current = fresh[fresh.length - 1]!.created_at
          if (message.sender_id !== currentProfileId) {
            void markRead(conversationId)
          }
        },
      )
    })
  }, [onMessage, conversationId, currentProfileId, markRead])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages.length])

  return (
    <>
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4"
      >
        {messages.length === 0 ? (
          <p className="m-auto text-sm text-(--color-ink-faint)">
            Todavía no hay mensajes en esta conversación.
          </p>
        ) : (
          messages.map((message, index) => {
            const previous = messages[index - 1]
            const own = message.sender_id === currentProfileId
            const showMeta =
              !own &&
              (previous == null || previous.sender_id !== message.sender_id)
            return (
              <MessageBubble
                key={message.id}
                message={message}
                own={own}
                showMeta={showMeta}
                isGroup={isGroup}
              />
            )
          })
        )}
      </div>
      <MessageComposer conversationId={conversationId} />
    </>
  )
}
