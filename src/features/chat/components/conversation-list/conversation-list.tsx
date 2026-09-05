import { ConversationListLive } from './conversation-list-live'
import { NewConversationActions } from './new-conversation-actions'
import type {
  ChatConversationListItem,
  ChatConversationMemberOption,
} from '@/features/chat/types'

export function ConversationList({
  conversations,
  candidates,
  canCreateEveryone,
  currentProfileId,
}: {
  conversations: ChatConversationListItem[]
  candidates: ChatConversationMemberOption[]
  canCreateEveryone: boolean
  currentProfileId: string
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-(--color-line) px-4 py-4">
        <h1 className="text-lg font-bold leading-none">Chat</h1>
        <NewConversationActions
          candidates={candidates}
          canCreateEveryone={canCreateEveryone}
        />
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
