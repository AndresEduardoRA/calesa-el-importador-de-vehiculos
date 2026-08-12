import Link from 'next/link'
import { ArrowUpRight, Bell } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { notificationTypeLabel, relativeTime } from '@/lib/utils'
import { notificationHref } from '@/features/dashboard/lib/admin-alert-display'
import type { AdminQueueNotification } from '@/features/dashboard/queries/admin-queue-notifications'

/**
 * Notificaciones operativas sin leer, como sección propia dentro de la cola de
 * trabajo — nunca mezcladas con las tarjetas de vehículo.
 *
 * Las que apuntan a un vehículo que ya está en la tabla de alertas no llegan
 * acá: `buildAdminWorkQueue` las colapsa en un badge sobre la tarjeta de ese
 * vehículo, para no ver el mismo objeto dos veces.
 */
export function AdminNotificationsQueue({
  notifications,
  total,
}: {
  notifications: AdminQueueNotification[]
  /** No leídas operativas antes del tope de la consulta. */
  total: number
}) {
  if (notifications.length === 0) {
    return null
  }

  return (
    <section className="space-y-2 pt-1">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-(--color-ink-soft)">
          <Bell size={14} /> Sin leer
        </h3>
        <Link
          href="/notificaciones"
          className="text-xs text-(--color-ink-faint) hover:text-(--color-copper)"
        >
          Ver todas{total > notifications.length ? ` (${total})` : ''}
        </Link>
      </div>

      {notifications.map((n) => {
        const href = notificationHref(n)
        const body = (
          <Card className="p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="mb-0.5 flex flex-wrap items-center gap-2">
                  <span className="badge">{notificationTypeLabel[n.type]}</span>
                  <span className="text-xs text-(--color-ink-faint)">
                    {relativeTime(n.createdAt)}
                  </span>
                </div>
                <p className="truncate text-sm font-medium">{n.title}</p>
                {n.body && (
                  <p className="line-clamp-2 text-xs text-(--color-ink-soft)">
                    {n.body}
                  </p>
                )}
              </div>
              {href && (
                <ArrowUpRight
                  size={14}
                  className="mt-1 shrink-0 text-(--color-ink-faint)"
                />
              )}
            </div>
          </Card>
        )

        return href ? (
          <Link key={n.id} href={href} className="block">
            {body}
          </Link>
        ) : (
          <div key={n.id}>{body}</div>
        )
      })}
    </section>
  )
}
