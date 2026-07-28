'use client'

import { useEffect, useState } from 'react'
import type { NotificationRow } from '@/types/database'
import { markRead, markAllRead } from '../actions'
import {
  fetchRecentNotifications,
  subscribeToNewNotifications,
  BELL_LIMIT,
} from '../queries/notifications.client'

export function useNotificationsBell(userId: string) {
  const [items, setItems] = useState<NotificationRow[]>([])

  useEffect(() => {
    let mounted = true

    fetchRecentNotifications(userId).then((data) => {
      if (mounted) {
        setItems(data)
      }
    })

    const unsubscribe = subscribeToNewNotifications(userId, (notification) => {
      setItems((prev) => [notification, ...prev].slice(0, BELL_LIMIT))
    })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [userId])

  const unread = items.filter((n) => !n.is_read).length

  // Solo se actualiza el estado local si el RPC fue bien: antes se marcaba como
  // leído aunque fallara, y el badge mentía hasta el siguiente reload.
  async function markAll() {
    const res = await markAllRead()
    if (res.error) {
      return
    }
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
  }

  async function markOne(id: string) {
    const res = await markRead(id)
    if (res.error) {
      return
    }
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
    )
  }

  return { items, unread, markAll, markOne }
}
