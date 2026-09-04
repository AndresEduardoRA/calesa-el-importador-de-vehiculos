import { ConversationListLive } from './conversation-list-live'
import type { ChatConversationListItem } from '@/features/chat/types'

export function ConversationList({
  conversations,
  currentProfileId,
}: {
  conversations: ChatConversationListItem[]
  currentProfileId: string
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-(--color-line) px-4 py-4">
        <h1 className="text-lg font-bold leading-none">Chat</h1>
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
        <ConversationListLive
          initialConversations={conversations}
          currentProfileId={currentProfileId}
        />
      </div>
    </div>
  )
}
