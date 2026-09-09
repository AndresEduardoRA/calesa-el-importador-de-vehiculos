import { requireProfile } from '@/features/auth/lib/auth'
import { ChatScreen } from '@/features/chat/components/chat-screen'
import {
  getChatConversationCandidates,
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
  const [messages, roster, agendaItems] = activeConversation
    ? await Promise.all([
        getChatMessages(activeConversation.id),
        getChatConversationRoster(activeConversation.id),
        getChatConversationAgendaItems(activeConversation.id),
      ])
    : [[], [], []]
  // `members` (roster de la conversación SIN quien pide, para el checklist
  // de `ChatCreateModal`) se deriva de `roster` en vez de llamar a
  // `getChatConversationMembers` aparte: `roster` ya trae `is_blocked` para
  // TODOS los miembros (`getChatConversationRoster`, sin cambios) y no hay
  // ninguna razón para pedir la misma membresía dos veces. Cierra la
  // decisión pendiente de mostrar bloqueados como marcables CON el chip
  // "Bloqueado" — ver DECISIONES.md 2026-09-04/2026-09-08 y
  // `ChatCreateModal`.
  const members = roster
    .filter((m) => m.id !== profile.id)
    .map((m) => ({
      id: m.id,
      full_name: m.full_name,
      is_blocked: m.is_blocked,
    }))
  const canCreateEveryone = profile.role === 'admin' || profile.role === 'owner'

  return (
    <div className="flex flex-col">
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
        currentProfileIsBlocked={profile.is_blocked}
      />
    </div>
  )
}
