'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import Link from 'next/link'
import { Check, CheckCheck, Bell } from 'lucide-react'
import { relativeTime, notificationTypeLabel } from '@/lib/utils'
import type { NotificationRow } from '@/types/database'
import { useNotificationsContext } from './notifications-provider'
import { useWebContactRequests } from '../hooks/use-web-contact-requests'
import { WebContactActions } from './web-contact-actions'

function refHref(n: NotificationRow): string | null {
  if (!n.ref_table || !n.ref_id) {
    return null
  }
  if (n.ref_table === 'vehicles') {
    return `/vehiculos/usa/${n.ref_id}`
  }
  if (n.ref_table === 'leads') {
    return `/leads/${n.ref_id}`
  }
  if (n.ref_table === 'events') {
    return `/agenda`
  }
  return null
}

export function NotificationList({
  notifications,
}: {
  notifications: NotificationRow[]
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  // Se marca a través del contexto (no llamando a las actions directamente):
  // así el badge del sidebar y la campanita se actualizan al instante. El
  // `router.refresh()` sigue haciendo falta para refrescar ESTA lista, que es
  // server-side y paginada.
  const { markOne, markAll } = useNotificationsContext()
  const webContact = useWebContactRequests(notifications)

  const unread = notifications.filter((n) => !n.is_read).length

  async function readOne(id: string) {
    await markOne(id)
    router.refresh()
  }

  async function handleWebContactResolved(n: NotificationRow) {
    if (!n.is_read) {
      await markOne(n.id)
    }
    router.refresh()
  }
  async function readAll() {
    setBusy(true)
    await markAll()
    setBusy(false)
    router.refresh()
  }

  if (notifications.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded border border-dashed border-[var(--color-line-strong)] px-6 py-16 text-center">
        <Bell size={32} className="text-[var(--color-ink-faint)]" />
        <p className="mt-3 font-semibold">Sin notificaciones</p>
        <p className="text-sm text-[var(--color-ink-soft)]">
          Te avisaremos cuando algo pase.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {unread > 0 && (
        <div className="flex justify-end">
          <button
            onClick={readAll}
            disabled={busy}
            className="btn btn-ghost btn-sm"
          >
            <CheckCheck size={14} /> Marcar todas como leídas
          </button>
        </div>
      )}
      <ul className="space-y-2">
        {notifications.map((n) => {
          const href = refHref(n)
          const inner = (
            <div
              className={`flex items-start gap-3 rounded border p-4 transition-colors ${
                n.is_read
                  ? 'border-[var(--color-line)] bg-[var(--color-surface)]'
                  : 'border-[var(--color-copper)]/40 bg-[var(--color-copper-soft)]/40'
              }`}
            >
              {!n.is_read && (
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--color-copper)]" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{n.title}</p>
                  <span className="shrink-0 text-xs text-[var(--color-ink-faint)]">
                    {relativeTime(n.created_at)}
                  </span>
                </div>
                {n.body && (
                  <p className="mt-0.5 text-sm text-[var(--color-ink-soft)]">
                    {n.body}
                  </p>
                )}
                <span className="mt-1.5 inline-block text-xs text-[var(--color-ink-faint)]">
                  {notificationTypeLabel[n.type]}
                </span>
                <WebContactActions
                  notification={n}
                  summary={n.ref_id ? webContact.byId[n.ref_id] : undefined}
                  loaded={webContact.loaded}
                  onConfirmed={() => {
                    if (n.ref_id) {
                      webContact.patch(n.ref_id, { status: 'contacted' })
                    }
                    void handleWebContactResolved(n)
                  }}
                  onLinked={(leadId) => {
                    if (n.ref_id) {
                      webContact.patch(n.ref_id, { lead_id: leadId })
                      void webContact.refetchOne(n.ref_id)
                    }
                    void handleWebContactResolved(n)
                  }}
                />
              </div>
              {!n.is_read && (
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    readOne(n.id)
                  }}
                  title="Marcar como leída"
                  className="rounded p-1 text-[var(--color-ink-faint)] hover:text-[var(--color-copper)]"
                >
                  <Check size={15} />
                </button>
              )}
            </div>
          )
          return (
            <li key={n.id}>
              {href ? (
                <Link href={href} onClick={() => !n.is_read && readOne(n.id)}>
                  {inner}
                </Link>
              ) : (
                inner
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
