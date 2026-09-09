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
      <div className="flex items-center justify-between px-3.5 py-3.5">
        <h1 className="text-base font-semibold tracking-tight">Chat</h1>
        <NewConversationActions
          candidates={candidates}
          canCreateEveryone={canCreateEveryone}
        />
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-x-hidden overflow-y-auto px-2.5 pb-3">
        <ConversationListLive
          initialConversations={conversations}
          currentProfileId={currentProfileId}
        />
      </div>
    </div>
  )
}
