import Link from 'next/link'
import { ChevronLeft, MessageCircle } from 'lucide-react'
import { cn, initials } from '@/lib/utils'
import { ConversationInfoButton } from '@/features/chat/components/conversation-detail-panel'
import { MessageList } from './message-list'
import type {
  ChatConversationListItem,
  ChatConversationMemberOption,
  ChatMessageWithRefs,
} from '@/features/chat/types'
import type { UserRole } from '@/types/database'

export function MessageTimeline({
  conversation,
  messages,
  members,
  currentProfileId,
  currentProfileRole,
  currentProfileIsBlocked = false,
}: {
  conversation: ChatConversationListItem | null
  messages: ChatMessageWithRefs[]
  members: ChatConversationMemberOption[]
  currentProfileId: string
  /** Para el gate de permisos de `ChatFichaDrawer` (`canManageEvent`/`isEventInPersonalAgenda`). */
  currentProfileRole: UserRole
  /** Ver `MessageComposer#isBlocked`. */
  currentProfileIsBlocked?: boolean
}) {
  if (!conversation) {
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-2 bg-(--color-paper) p-6 text-center text-sm text-(--color-ink-faint)">
        <MessageCircle size={28} />
        Elegí una conversación de la izquierda para ver sus mensajes.
      </div>
    )
  }

  const isGroup = conversation.kind === 'group'

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-(--color-paper)">
      <div className="flex flex-none items-center gap-3 border-b border-(--color-line) px-4 py-3">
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
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">
          {conversation.display_name}
        </p>
        <ConversationInfoButton className="ml-auto" />
      </div>

      <MessageList
        conversation={conversation}
        initialMessages={messages}
        members={members}
        currentProfileId={currentProfileId}
        currentProfileRole={currentProfileRole}
        currentProfileIsBlocked={currentProfileIsBlocked}
      />
    </div>
  )
}
