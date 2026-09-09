'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import {
  setChatWidgetOpen,
  useChatWidgetOpen,
} from '@/lib/layout/chat-widget-open'
import {
  getChatConversationCandidatesClient,
  getChatConversationsClient,
} from '@/features/chat/queries/chat-realtime.client'
import { ChatWidgetBubble } from './chat-widget-bubble'
import { ChatWidgetPanel } from './chat-widget-panel'
import type {
  ChatConversationListItem,
  ChatConversationMemberOption,
} from '@/features/chat/types'
import type { UserRole } from '@/types/database'

const DESKTOP_QUERY = '(min-width: 1024px)'

function subscribeViewport(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY)
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}
function getViewportSnapshot() {
  return window.matchMedia(DESKTOP_QUERY).matches
}
function getViewportServerSnapshot() {
  return false
}

/**
 * `hidden lg:block` dejaría la burbuja en el DOM (solo `display:none`) por
 * debajo de `lg` — acá se pide que esté AUSENTE, no solo oculta (no hay
 * chrome mobile fijo en este repo con el que coordinar una burbuja de 56px
 * pegada abajo a la derecha, ver DECISIONES.md), así que el corte de
 * viewport se hace en JS con `matchMedia`, no con una clase de Tailwind.
 */
function useIsDesktopViewport(): boolean {
  return useSyncExternalStore(
    subscribeViewport,
    getViewportSnapshot,
    getViewportServerSnapshot,
  )
}

/**
 * Chrome del dashboard, montado en `(dashboard)/layout.tsx` dentro de
 * `<ChatProvider>`. Se oculta enteramente (bubble Y panel) en `/chat` — la
 * página completa ya cubre lo mismo, mostrar los dos sería redundante — y
 * por debajo de `lg` — solo la ruta `/chat` existe ahí. Ninguno de los dos
 * guards toca `widgetOpen`/`selectedConversationId`: son guards de render,
 * el estado sigue vivo y el widget reaparece tal cual estaba al volver a
 * una ruta/viewport donde sí corresponde mostrarlo.
 *
 * `conversations`/`candidates` se cargan perezosos (recién al primer
 * `open`), no desde el layout del servidor: cero costo para quien nunca
 * toca el widget.
 */
export function ChatWidgetLauncher({
  currentProfileId,
  currentProfileRole,
  currentProfileIsBlocked,
  canCreateEveryone,
}: {
  currentProfileId: string
  /** Para el gate de permisos de `ChatFichaDrawer`, ver `MessageTimeline`. */
  currentProfileRole: UserRole
  /** Ver `MessageComposer#isBlocked`. */
  currentProfileIsBlocked: boolean
  canCreateEveryone: boolean
}) {
  const pathname = usePathname()
  const isDesktop = useIsDesktopViewport()
  const widgetOpen = useChatWidgetOpen()
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null)
  const [conversations, setConversations] = useState<
    ChatConversationListItem[] | null
  >(null)
  const [candidates, setCandidates] = useState<
    ChatConversationMemberOption[] | null
  >(null)
  const bubbleRef = useRef<HTMLButtonElement>(null)
  const wasOpenRef = useRef(widgetOpen)

  useEffect(() => {
    if (widgetOpen && conversations == null) {
      Promise.all([
        getChatConversationsClient(),
        getChatConversationCandidatesClient(currentProfileId),
      ]).then(([convs, cands]) => {
        setConversations(convs)
        setCandidates(cands)
      })
    }
  }, [widgetOpen, conversations, currentProfileId])

  // Devuelve el foco a la burbuja al minimizar — no "lo último que tenía
  // foco" (el default de `useFocusTrap`, que ya no aplica: el panel se
  // desmonta al minimizar y esa restauración corre para el elemento que
  // tenía foco DENTRO del panel un instante antes, no la burbuja).
  useEffect(() => {
    if (wasOpenRef.current && !widgetOpen) {
      bubbleRef.current?.focus()
    }
    wasOpenRef.current = widgetOpen
  }, [widgetOpen])

  if (pathname === '/chat' || !isDesktop) {
    return null
  }

  function refetchConversations() {
    Promise.all([
      getChatConversationsClient(),
      getChatConversationCandidatesClient(currentProfileId),
    ]).then(([convs, cands]) => {
      setConversations(convs)
      setCandidates(cands)
    })
  }

  function handleConversationCreated(conversationId: string) {
    refetchConversations()
    setSelectedConversationId(conversationId)
  }

  function handleMinimize() {
    setSelectedConversationId(null)
    setChatWidgetOpen(false)
  }

  if (!widgetOpen) {
    return (
      <ChatWidgetBubble
        buttonRef={bubbleRef}
        onOpen={() => setChatWidgetOpen(true)}
      />
    )
  }

  if (conversations == null || candidates == null) {
    return (
      <div className="fixed right-6 bottom-6 z-40 flex h-[min(560px,calc(100vh-3rem))] w-[376px] max-w-[calc(100vw-3rem)] items-center justify-center rounded-2xl border border-(--color-line) bg-(--color-paper) text-sm text-(--color-ink-faint) shadow-2xl">
        Cargando…
      </div>
    )
  }

  return (
    <ChatWidgetPanel
      currentProfileId={currentProfileId}
      currentProfileRole={currentProfileRole}
      currentProfileIsBlocked={currentProfileIsBlocked}
      canCreateEveryone={canCreateEveryone}
      conversations={conversations}
      candidates={candidates}
      selectedConversationId={selectedConversationId}
      onSelectConversation={setSelectedConversationId}
      onConversationCreated={handleConversationCreated}
      onMinimize={handleMinimize}
    />
  )
}
