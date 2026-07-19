import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader } from '@/components/ui/ui'
import { PaginationBar } from '@/components/ui/pagination'
import { NotificationList } from '@/features/notificaciones/components/notification-list'
import { markRead, markAllRead } from '@/features/notificaciones/actions'
import { getNotificationsList } from '@/features/notificaciones/queries/notifications-list'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 20

export default async function NotificacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  await requireProfile()

  const { notifications, total } = await getNotificationsList(from, to)

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Bandeja"
        title="Notificaciones"
        subtitle="Subastas, cambios de estado, pagos y recordatorios."
      />
      <NotificationList
        notifications={notifications}
        onRead={markRead}
        onReadAll={markAllRead}
      />
      <PaginationBar
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        searchParams={sp}
        basePath="/notificaciones"
      />
    </div>
  )
}
