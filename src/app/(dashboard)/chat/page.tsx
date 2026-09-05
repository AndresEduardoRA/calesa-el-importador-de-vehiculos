import { requireProfile } from '@/features/auth/lib/auth'
import { ChatScreen } from '@/features/chat/components/chat-screen'
import {
  getChatConversationMembers,
  getChatConversations,
} from '@/features/chat/queries/chat-conversations'
import { getChatMessages } from '@/features/chat/queries/chat-messages'

export const dynamic = 'force-dynamic'

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string }>
}) {
  const sp = await searchParams
  const profile = await requireProfile()

  const conversations = await getChatConversations()
  const activeConversation = conversations.find((c) => c.id === sp.c) ?? null
  const [messages, members] = activeConversation
    ? await Promise.all([
        getChatMessages(activeConversation.id),
        getChatConversationMembers(activeConversation.id, profile.id),
      ])
    : [[], []]

  return (
    <div className="section flex flex-col">
      <ChatScreen
        conversations={conversations}
        activeConversation={activeConversation}
        messages={messages}
        members={members}
        currentProfileId={profile.id}
      />
    </div>
  )
}
