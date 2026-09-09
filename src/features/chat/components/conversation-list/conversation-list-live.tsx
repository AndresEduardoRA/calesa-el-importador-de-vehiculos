'use client'

import { useEffect, useMemo, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useChatContext } from '../chat-provider'
import { ConversationListItem } from './conversation-list-item'
import type { ChatConversationListItem } from '@/features/chat/types'

type ConversationFilter = 'all' | 'unread' | 'group' | 'direct'

const FILTERS: { value: ConversationFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'unread', label: 'No leídos' },
  { value: 'group', label: 'Grupos' },
  { value: 'direct', label: 'Directos' },
]

/** Puramente client-side sobre las conversaciones ya cargadas — no pagina ni vuelve a pedir nada al servidor. */
function matchesFilter(
  conversation: ChatConversationListItem,
  filter: ConversationFilter,
): boolean {
  switch (filter) {
    case 'unread':
      return conversation.unread_count > 0
    case 'group':
      return conversation.kind === 'group'
    case 'direct':
      return conversation.kind === 'direct'
    default:
      return true
  }
}

/**
 * Cuerpo reactivo del listado: recibe `initialConversations` del server
 * (`getChatConversations()`, sin cambios) y lo actualiza suscribiéndose a
 * `onMessage` (contexto de `ChatProvider`, un solo canal para toda la
 * pantalla) — preview y no-leídos por conversación. La fila cruda de
 * `chat_messages` alcanza para esto (a diferencia del timeline, acá no
 * hace falta `sender_name`/`event`/`task` resueltos: la preview de una
 * ficha ya se conforma con el `kind`, ver `ConversationPreview` en
 * `conversation-list-item.tsx`).
 *
 * El filtro Todos/No leídos/Grupos/Directos (`chat.dc.html`) es puro estado
 * de cliente sobre `conversations` — no toca la capa de datos ni el orden
 * que ya trae `getChatConversations()`.
 */
export function ConversationListLive({
  initialConversations,
  currentProfileId,
  onSelectConversation,
  activeConversationId,
}: {
  initialConversations: ChatConversationListItem[]
  currentProfileId: string
  /** Ver `ConversationListItem#onSelect` — reusado tal cual por el widget. */
  onSelectConversation?: (id: string) => void
  /**
   * Override de `context.openConversationId` para decidir qué fila se ve
   * "abierta" (highlight + 0 no-leídos). El widget tiene su propia noción
   * de conversación a la vista, independiente de `/chat?c=` — `undefined`
   * (prop ausente) preserva el comportamiento de siempre; `null` es un
   * valor legítimo ("nada elegido en el widget todavía").
   */
  activeConversationId?: string | null
}) {
  const { onMessage, openConversationId } = useChatContext()
  const [conversations, setConversations] = useState(initialConversations)
  const [filter, setFilter] = useState<ConversationFilter>('all')
  const effectiveActiveId =
    activeConversationId !== undefined
      ? activeConversationId
      : openConversationId
  const filteredConversations = useMemo(
    () => conversations.filter((c) => matchesFilter(c, filter)),
    [conversations, filter],
  )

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
      <div className="mb-2 flex flex-wrap gap-1.5 px-0.5">
        {FILTERS.map((f) => {
          const active = filter === f.value
          return (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              aria-pressed={active}
              className={cn(
                'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                active
                  ? 'border-(--color-copper) bg-copper-soft text-(--color-copper-ink)'
                  : 'border-(--color-line) text-(--color-ink-faint) hover:border-(--color-line-strong) hover:text-(--color-ink-soft)',
              )}
            >
              {f.label}
            </button>
          )
        })}
      </div>

      {filteredConversations.length === 0 ? (
        <p className="px-2.5 py-6 text-center text-xs text-(--color-ink-faint)">
          Ninguna conversación coincide con este filtro.
        </p>
      ) : (
        filteredConversations.map((conversation) => (
          <ConversationListItem
            key={conversation.id}
            // La conversación activa siempre se ve al día: es la misma que
            // `message-list.tsx` está marcando leída en paralelo, mostrar 0
            // acá es correcto por construcción y evita un segundo mecanismo
            // de sincronización solo para esto.
            conversation={
              conversation.id === effectiveActiveId
                ? { ...conversation, unread_count: 0 }
                : conversation
            }
            active={conversation.id === effectiveActiveId}
            {...(onSelectConversation
              ? { onSelect: onSelectConversation }
              : {})}
          />
        ))
      )}
    </>
  )
}
