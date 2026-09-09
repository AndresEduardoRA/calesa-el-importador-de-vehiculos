'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, Maximize2, Minus } from 'lucide-react'
import { cn, initials } from '@/lib/utils'
import { hasOpenModal } from '@/components/ui/modal'
import { hasOpenDrawer } from '@/components/ui/drawer'
import { useFocusTrap } from '@/hooks/use-focus-trap'
import { useChatContext } from '../chat-provider'
import { ConversationListLive } from '../conversation-list/conversation-list-live'
import { NewConversationActions } from '../conversation-list/new-conversation-actions'
import { MessageList } from '../message-timeline/message-list'
import {
  getChatConversationMembersClient,
  getChatMessagesClient,
} from '@/features/chat/queries/chat-realtime.client'
import type {
  ChatConversationListItem,
  ChatConversationMemberOption,
  ChatMessageWithRefs,
} from '@/features/chat/types'
import type { UserRole } from '@/types/database'

function MinimizeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Minimizar"
      title="Minimizar"
      className="flex h-7 w-7 items-center justify-center rounded-lg text-(--color-ink-soft) hover:bg-(--color-surface-2)"
    >
      <Minus size={16} />
    </button>
  )
}

/**
 * Lado conversación: se monta/desmonta de verdad según haya o no
 * `selectedConversationId` (a diferencia del lado lista, ver
 * `ChatWidgetPanel`) — si quedara vivo-pero-oculto seguiría marcando
 * leída una conversación que el usuario ya no mira (`MessageList` lo hace
 * con solo estar montado para ese id). El `key` que le pone el padre en
 * cada cambio de conversación fuerza este remount, y con él el mount
 * effect de `MessageList` (marca-leído-al-abrir, deliberadamente `[]`)
 * vuelve a correr para la conversación nueva.
 */
function ChatWidgetConversation({
  conversationId,
  conversations,
  currentProfileId,
  currentProfileRole,
  currentProfileIsBlocked,
  onBack,
  onMinimize,
}: {
  conversationId: string
  conversations: ChatConversationListItem[]
  currentProfileId: string
  currentProfileRole: UserRole
  /** Ver `MessageComposer#isBlocked`. */
  currentProfileIsBlocked: boolean
  onBack: () => void
  onMinimize: () => void
}) {
  const { setWidgetConversationId } = useChatContext()
  const [data, setData] = useState<{
    messages: ChatMessageWithRefs[]
    members: ChatConversationMemberOption[]
  } | null>(null)
  const conversation =
    conversations.find((c) => c.id === conversationId) ?? null

  useEffect(() => {
    setWidgetConversationId(conversationId)
    let cancelled = false
    Promise.all([
      getChatMessagesClient(conversationId),
      getChatConversationMembersClient(conversationId, currentProfileId),
    ]).then(([messages, members]) => {
      if (!cancelled) {
        setData({ messages, members })
      }
    })
    return () => {
      cancelled = true
      setWidgetConversationId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, currentProfileId])

  if (!conversation) {
    return null
  }

  const isGroup = conversation.kind === 'group'

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-(--color-line) px-3 py-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver al listado"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          <ChevronLeft size={18} />
        </button>
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center text-[0.65rem] font-bold bg-copper-soft text-(--color-copper-dark)',
            isGroup ? 'rounded-lg' : 'rounded-full',
          )}
        >
          {initials(conversation.display_name)}
        </span>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">
          {conversation.display_name}
        </p>
        <Link
          href={`/chat?c=${conversation.id}`}
          aria-label="Abrir en página completa"
          title="Abrir en página completa"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          <Maximize2 size={14} />
        </Link>
        <MinimizeButton onClick={onMinimize} />
      </div>

      {data == null ? (
        <div className="flex flex-1 items-center justify-center bg-(--color-paper) text-sm text-(--color-ink-faint)">
          Cargando…
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col bg-(--color-paper)">
          <MessageList
            conversation={conversation}
            initialMessages={data.messages}
            members={data.members}
            currentProfileId={currentProfileId}
            currentProfileRole={currentProfileRole}
            currentProfileIsBlocked={currentProfileIsBlocked}
          />
        </div>
      )}
    </div>
  )
}

export function ChatWidgetPanel({
  currentProfileId,
  currentProfileRole,
  currentProfileIsBlocked,
  canCreateEveryone,
  conversations,
  candidates,
  selectedConversationId,
  onSelectConversation,
  onConversationCreated,
  onMinimize,
}: {
  currentProfileId: string
  currentProfileRole: UserRole
  /** Ver `MessageComposer#isBlocked`. */
  currentProfileIsBlocked: boolean
  canCreateEveryone: boolean
  conversations: ChatConversationListItem[]
  candidates: ChatConversationMemberOption[]
  selectedConversationId: string | null
  onSelectConversation: (id: string | null) => void
  onConversationCreated: (conversationId: string) => void
  onMinimize: () => void
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  useFocusTrap(panelRef, { enabled: true })

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') {
        return
      }
      // Un modal de creación/evento (`Modal`) o una ficha de agenda
      // (`Drawer`, ver `ChatFichaDrawer`) abiertos encima se cierran con su
      // propia pila — sin esta guarda, el mismo Escape minimizaría el
      // widget de abajo a la vez.
      if (hasOpenModal() || hasOpenDrawer()) {
        return
      }
      onMinimize()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onMinimize])

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Chat"
      tabIndex={-1}
      className="fixed right-6 bottom-6 z-40 flex h-[min(540px,calc(100vh-3rem))] w-94 max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-paper-soft) shadow-2xl outline-none"
    >
      {/*
        El lado lista queda SIEMPRE montado, oculto por CSS: su `onMessage`
        solo hace `setState` local (ver `ConversationListLive`), así que
        mantenerlo vivo en segundo plano es gratis y conserva previews/
        no-leídos al día mientras se mira una conversación. `key` sobre el
        conjunto de ids fuerza un remount SOLO cuando cambia qué
        conversaciones existen (se creó una nueva) — no en cada mensaje.
      */}
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col',
          selectedConversationId != null && 'hidden',
        )}
      >
        <div className="flex items-center justify-between border-b border-(--color-line) px-3 py-2">
          <h2 className="text-sm font-semibold">Chat</h2>
          <div className="flex items-center gap-1">
            <NewConversationActions
              candidates={candidates}
              canCreateEveryone={canCreateEveryone}
              onCreated={onConversationCreated}
            />
            <MinimizeButton onClick={onMinimize} />
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
          <ConversationListLive
            key={conversations.map((c) => c.id).join(',')}
            initialConversations={conversations}
            currentProfileId={currentProfileId}
            onSelectConversation={onSelectConversation}
            activeConversationId={selectedConversationId}
          />
        </div>
      </div>

      {selectedConversationId != null && (
        <ChatWidgetConversation
          key={selectedConversationId}
          conversationId={selectedConversationId}
          conversations={conversations}
          currentProfileId={currentProfileId}
          currentProfileRole={currentProfileRole}
          currentProfileIsBlocked={currentProfileIsBlocked}
          onBack={() => onSelectConversation(null)}
          onMinimize={onMinimize}
        />
      )}
    </div>
  )
}
