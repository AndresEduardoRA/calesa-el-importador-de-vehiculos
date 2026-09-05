import { cn } from '@/lib/utils'
import { ConversationList } from './conversation-list'
import { MessageTimeline } from './message-timeline'
import { ConversationDetailPanel } from './conversation-detail-panel'
import type {
  ChatConversationListItem,
  ChatConversationMemberOption,
  ChatConversationRosterMember,
  ChatMessageWithRefs,
} from '@/features/chat/types'
import type { UserRole } from '@/types/database'

export function ChatScreen({
  conversations,
  activeConversation,
  messages,
  members,
  roster,
  agendaItems,
  candidates,
  canCreateEveryone,
  currentProfileId,
  currentProfileRole,
}: {
  conversations: ChatConversationListItem[]
  activeConversation: ChatConversationListItem | null
  messages: ChatMessageWithRefs[]
  members: ChatConversationMemberOption[]
  roster: ChatConversationRosterMember[]
  agendaItems: ChatMessageWithRefs[]
  candidates: ChatConversationMemberOption[]
  canCreateEveryone: boolean
  currentProfileId: string
  /** Para el gate de permisos de `ChatFichaDrawer`, ver `MessageTimeline`. */
  currentProfileRole: UserRole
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
          candidates={candidates}
          canCreateEveryone={canCreateEveryone}
          currentProfileId={currentProfileId}
        />
      </div>
      <div
        className={cn(
          'relative flex min-w-0 flex-1 flex-col',
          !hasActive && 'hidden lg:flex',
        )}
      >
        <MessageTimeline
          conversation={activeConversation}
          messages={messages}
          members={members}
          currentProfileId={currentProfileId}
          currentProfileRole={currentProfileRole}
        />
        {activeConversation && (
          <ConversationDetailPanel
            conversation={activeConversation}
            roster={roster}
            agendaItems={agendaItems}
            otherMemberIds={members.map((m) => m.id)}
            isCreator={activeConversation.created_by === currentProfileId}
          />
        )}
      </div>
    </div>
  )
}
