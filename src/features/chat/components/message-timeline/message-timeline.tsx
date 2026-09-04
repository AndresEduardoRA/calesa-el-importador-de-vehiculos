import Link from 'next/link'
import { ChevronLeft, MessageCircle } from 'lucide-react'
import { cn, initials } from '@/lib/utils'
import { MessageBubble } from './message-bubble'
import type {
  ChatConversationListItem,
  ChatMessageWithRefs,
} from '@/features/chat/types'

export function MessageTimeline({
  conversation,
  messages,
  currentProfileId,
}: {
  conversation: ChatConversationListItem | null
  messages: ChatMessageWithRefs[]
  currentProfileId: string
}) {
  if (!conversation) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-(--color-ink-faint)">
        <MessageCircle size={28} />
        Elegí una conversación de la izquierda para ver sus mensajes.
      </div>
    )
  }

  const isGroup = conversation.kind === 'group'

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-(--color-line) px-4 py-3">
        <Link
          href="/chat"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-(--color-ink-soft) hover:bg-(--color-surface-2) lg:hidden"
          aria-label="Volver al listado de conversaciones"
        >
          <ChevronLeft size={18} />
        </Link>
        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center text-xs font-bold bg-copper-soft text-(--color-copper-dark)',
            isGroup ? 'rounded-lg' : 'rounded-full',
          )}
        >
          {initials(conversation.display_name)}
        </span>
        <p className="truncate text-sm font-semibold">
          {conversation.display_name}
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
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
    </div>
  )
}
