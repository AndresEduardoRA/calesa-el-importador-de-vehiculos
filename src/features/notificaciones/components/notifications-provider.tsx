'use client'

import { createContext, useContext } from 'react'
import type { NotificationRow } from '@/types/database'
import { useNotificationsBell } from '../hooks/use-notifications-bell'

interface NotificationsContextValue {
  items: NotificationRow[]
  unread: number
  markAll: () => Promise<void>
  markOne: (id: string) => Promise<void>
}

const NotificationsContext = createContext<NotificationsContextValue | null>(
  null,
)

/**
 * Eleva `useNotificationsBell` al layout para que la campanita del topbar y el
 * badge del sidebar compartan un único fetch y un único canal de realtime, y
 * queden siempre sincronizados entre sí. No cambia el mecanismo: sigue siendo
 * el mismo hook (fetch inicial + `postgres_changes`), solo sube de nivel.
 */
export function NotificationsProvider({
  userId,
  children,
}: {
  userId: string
  children: React.ReactNode
}) {
  const value = useNotificationsBell(userId)

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  )
}

export function useNotificationsContext(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext)
  if (!ctx) {
    throw new Error(
      'useNotificationsContext debe usarse dentro de <NotificationsProvider>',
    )
  }
  return ctx
}
