'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { Bell, Check, BellOff, BellRing } from 'lucide-react'
import { notificationTypeLabel, relativeTime } from '@/lib/utils'
import { usePushSubscription } from '@/hooks/use-push-subscription'
import { useClickOutside } from '@/hooks/use-click-outside'
import { useNotificationsContext } from './notifications-provider'
import { useWebContactRequests } from '../hooks/use-web-contact-requests'
import { WebContactActions } from './web-contact-actions'

export function NotificationsBell() {
  // El estado vive en `NotificationsProvider` (layout) para compartirlo con el
  // badge del sidebar: un solo fetch y un solo canal de realtime.
  const { items, unread, markAll, markOne } = useNotificationsContext()
  const webContact = useWebContactRequests(items)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const push = usePushSubscription()

  useClickOutside(ref, () => setOpen(false))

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
              {/* Push toggle. Si el navegador no soporta push no se muestra,
                  pero si falta el service worker sí: aparece deshabilitado con
                  el motivo en el `title`, en vez de desaparecer sin más. */}
              {(push.state !== 'unsupported' || push.error) && (
                <button
                  onClick={
                    push.state === 'subscribed'
                      ? push.unsubscribe
                      : push.subscribe
                  }
                  disabled={
                    push.state === 'loading' ||
                    push.state === 'denied' ||
                    push.state === 'unsupported'
                  }
                  title={
                    push.error
                      ? push.error
                      : push.state === 'subscribed'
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
                <div
                  key={n.id}
                  className="border-b border-(--color-line) last:border-0"
                >
                  <button
                    onClick={() => markOne(n.id)}
                    className="flex w-full gap-3 px-4 py-3 text-left hover:bg-(--color-surface-2)"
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
                  {n.type === 'web_contact_assigned' && (
                    <div className="px-4 pb-3 pl-6.5">
                      <WebContactActions
                        notification={n}
                        summary={
                          n.ref_id ? webContact.byId[n.ref_id] : undefined
                        }
                        loaded={webContact.loaded}
                        onConfirmed={() => {
                          if (n.ref_id) {
                            webContact.patch(n.ref_id, {
                              status: 'contacted',
                            })
                          }
                          if (!n.is_read) {
                            markOne(n.id)
                          }
                        }}
                        onLinked={(leadId) => {
                          if (n.ref_id) {
                            webContact.patch(n.ref_id, { lead_id: leadId })
                            webContact.refetchOne(n.ref_id)
                          }
                          if (!n.is_read) {
                            markOne(n.id)
                          }
                        }}
                      />
                    </div>
                  )}
                </div>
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
