'use client'

import { createContext, useContext } from 'react'
import {
  useChatRealtime,
  type ChatRealtimeState,
} from '../hooks/use-chat-realtime'

const ChatContext = createContext<ChatRealtimeState | null>(null)

/**
 * Eleva `useChatRealtime` al layout para que el badge del sidebar y la
 * pantalla de `/chat` compartan un único canal de realtime y un único
 * `unreadTotal`, siempre sincronizados — mismo motivo que
 * `NotificationsProvider`.
 */
export function ChatProvider({
  userId,
  initialUnread,
  children,
}: {
  userId: string
  initialUnread: number
  children: React.ReactNode
}) {
  const value = useChatRealtime(userId, initialUnread)

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

export function useChatContext(): ChatRealtimeState {
  const ctx = useContext(ChatContext)
  if (!ctx) {
    throw new Error('useChatContext debe usarse dentro de <ChatProvider>')
  }
  return ctx
}
