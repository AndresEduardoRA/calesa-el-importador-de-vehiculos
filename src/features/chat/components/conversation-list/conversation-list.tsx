import { MessageCircle } from 'lucide-react'
import { ConversationListItem } from './conversation-list-item'
import type { ChatConversationListItem } from '@/features/chat/types'

export function ConversationList({
  conversations,
  activeConversationId,
}: {
  conversations: ChatConversationListItem[]
  activeConversationId: string | null
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-(--color-line) px-4 py-4">
        <h1 className="text-lg font-bold leading-none">Chat</h1>
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
        {conversations.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-(--color-ink-faint)">
            <MessageCircle size={24} />
            No tenés conversaciones todavía.
          </div>
        ) : (
          conversations.map((conversation) => (
            <ConversationListItem
              key={conversation.id}
              conversation={conversation}
              active={conversation.id === activeConversationId}
            />
          ))
        )}
      </div>
    </div>
  )
}
