import { requireProfile } from '@/features/auth/lib/auth'
import { ChatScreen } from '@/features/chat/components/chat-screen'
import {
  getChatConversationCandidates,
  getChatConversationMembers,
  getChatConversationRoster,
  getChatConversations,
} from '@/features/chat/queries/chat-conversations'
import {
  getChatConversationAgendaItems,
  getChatMessages,
} from '@/features/chat/queries/chat-messages'

export const dynamic = 'force-dynamic'

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string }>
}) {
  const sp = await searchParams
  const profile = await requireProfile()

  const [conversations, candidates] = await Promise.all([
    getChatConversations(),
    getChatConversationCandidates(profile.id),
  ])
  const activeConversation = conversations.find((c) => c.id === sp.c) ?? null
  const [messages, members, roster, agendaItems] = activeConversation
    ? await Promise.all([
        getChatMessages(activeConversation.id),
        getChatConversationMembers(activeConversation.id, profile.id),
        getChatConversationRoster(activeConversation.id),
        getChatConversationAgendaItems(activeConversation.id),
      ])
    : [[], [], [], []]
  const canCreateEveryone = profile.role === 'admin' || profile.role === 'owner'

  return (
    <div className="section flex flex-col">
      <ChatScreen
        conversations={conversations}
        activeConversation={activeConversation}
        messages={messages}
        members={members}
        roster={roster}
        agendaItems={agendaItems}
        candidates={candidates}
        canCreateEveryone={canCreateEveryone}
        currentProfileId={profile.id}
        currentProfileRole={profile.role}
      />
    </div>
  )
}
