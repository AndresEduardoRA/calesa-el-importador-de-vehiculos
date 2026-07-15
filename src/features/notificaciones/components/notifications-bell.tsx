'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bell, Check, BellOff, BellRing } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { notificationTypeLabel, relativeTime } from '@/lib/utils'
import { usePushSubscription } from '@/hooks/use-push-subscription'
import type { NotificationRow } from '@/types/database'

export function NotificationsBell({ userId }: { userId: string }) {
  const [items, setItems] = useState<NotificationRow[]>([])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const supabase = createClient()
  const push = usePushSubscription()

  const unread = items.filter((n) => !n.is_read).length

  useEffect(() => {
    let mounted = true

    async function load() {
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('recipient_id', userId)
        .order('created_at', { ascending: false })
        .limit(15)
      if (mounted && data) {
        setItems(data as NotificationRow[])
      }
    }
    load()

    const channel = supabase
      .channel('notifications-bell')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          setItems((prev) =>
            [payload.new as NotificationRow, ...prev].slice(0, 15),
          )
        },
      )
      .subscribe()

    return () => {
      mounted = false
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  async function markAll() {
    await supabase.rpc('mark_all_notifications_read')
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
  }

  async function markOne(id: string) {
    await supabase.rpc('mark_notification_read', { p_notification_id: id })
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
    )
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-11 w-11 items-center justify-center rounded-full border border-(--color-line-strong) bg-(--color-surface) text-(--color-ink-soft) transition-colors hover:text-(--color-ink)"
        aria-label="Notificaciones"
      >
        <Bell size={17} />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-(--color-copper) px-1 text-[0.6rem] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded border border-(--color-line-strong) bg-(--color-surface) shadow-xl">
          <div className="flex items-center justify-between border-b border-(--color-line) px-4 py-2.5">
            <span className="text-sm font-semibold">Notificaciones</span>
            <div className="flex items-center gap-2">
              {/* Push toggle */}
              {push.state !== 'unsupported' && (
                <button
                  onClick={
                    push.state === 'subscribed'
                      ? push.unsubscribe
                      : push.subscribe
                  }
                  disabled={push.state === 'loading' || push.state === 'denied'}
                  title={
                    push.state === 'subscribed'
                      ? 'Desactivar notificaciones push'
                      : push.state === 'denied'
                        ? 'Permiso denegado en el navegador'
                        : 'Activar notificaciones push'
                  }
                  className={`flex items-center gap-1 text-xs transition-colors ${
                    push.state === 'subscribed'
                      ? 'text-(--color-copper) hover:text-(--color-ink-soft)'
                      : push.state === 'denied'
                        ? 'cursor-not-allowed text-(--color-ink-faint)'
                        : 'text-(--color-ink-faint) hover:text-(--color-copper)'
                  }`}
                >
                  {push.state === 'subscribed' ? (
                    <BellRing size={13} />
                  ) : (
                    <BellOff size={13} />
                  )}
                </button>
              )}
              {unread > 0 && (
                <button
                  onClick={markAll}
                  className="flex items-center gap-1 text-xs text-(--color-copper) hover:underline"
                >
                  <Check size={13} /> Marcar todo
                </button>
              )}
            </div>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-(--color-ink-faint)">
                Sin notificaciones
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  onClick={() => markOne(n.id)}
                  className="flex w-full gap-3 border-b border-(--color-line) px-4 py-3 text-left last:border-0 hover:bg-(--color-surface-2)"
                >
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      background: n.is_read
                        ? 'transparent'
                        : 'var(--color-copper)',
                    }}
                  />
                  <div className="min-w-0">
                    <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-(--color-ink-faint)">
                      {notificationTypeLabel[n.type]}
                    </p>
                    <p className="text-sm font-medium leading-snug">
                      {n.title}
                    </p>
                    {n.body && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-(--color-ink-soft)">
                        {n.body}
                      </p>
                    )}
                    <p className="mt-1 text-[0.65rem] text-(--color-ink-faint)">
                      {relativeTime(n.created_at)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
          <Link
            href="/notificaciones"
            className="block border-t border-(--color-line) px-4 py-2.5 text-center text-xs font-medium text-(--color-copper) hover:bg-(--color-surface-2)"
          >
            Ver todas
          </Link>
        </div>
      )}
    </div>
  )
}
