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
  currentProfileIsBlocked,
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
  /** Ver `MessageComposer#isBlocked`. */
  currentProfileIsBlocked: boolean
}) {
  const hasActive = activeConversation != null

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-paper-soft)">
      <div
        className={cn(
          'flex w-full shrink-0 flex-col border-r border-(--color-line) lg:w-72.5',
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
      {/*
        Contenedor relativo del hilo + panel de detalle: por debajo de `xl`
        (o cuando no hay conversación) el panel es un overlay a 100% de este
        contenedor (`absolute inset-0` en `ConversationDetailPanel`); a
        partir de `xl` deja de ser overlay y se vuelve un hijo flex más
        (tercera columna de 296px, ver ese componente) — el ancho que le
        queda al hilo se ajusta solo porque este wrapper es `flex`.
      */}
      <div
        className={cn(
          'relative flex min-w-0 flex-1',
          !hasActive && 'hidden lg:flex',
        )}
      >
        <MessageTimeline
          conversation={activeConversation}
          messages={messages}
          members={members}
          currentProfileId={currentProfileId}
          currentProfileRole={currentProfileRole}
          currentProfileIsBlocked={currentProfileIsBlocked}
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
