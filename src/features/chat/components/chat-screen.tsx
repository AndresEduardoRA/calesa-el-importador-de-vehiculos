import { cn } from '@/lib/utils'
import { ConversationList } from './conversation-list'
import { MessageTimeline } from './message-timeline'
import type {
  ChatConversationListItem,
  ChatMessageWithRefs,
} from '@/features/chat/types'

export function ChatScreen({
  conversations,
  activeConversation,
  messages,
  currentProfileId,
}: {
  conversations: ChatConversationListItem[]
  activeConversation: ChatConversationListItem | null
  messages: ChatMessageWithRefs[]
  currentProfileId: string
}) {
  const hasActive = activeConversation != null

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-(--color-line) bg-(--color-surface)">
      <div
        className={cn(
          'flex w-full shrink-0 flex-col border-r border-(--color-line) lg:w-72',
          hasActive && 'hidden lg:flex',
        )}
      >
        <ConversationList
          conversations={conversations}
          activeConversationId={activeConversation?.id ?? null}
        />
      </div>
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          !hasActive && 'hidden lg:flex',
        )}
      >
        <MessageTimeline
          conversation={activeConversation}
          messages={messages}
          currentProfileId={currentProfileId}
        />
      </div>
    </div>
  )
}
