import { Bell, Clock, History } from 'lucide-react'
import { AdminNotificationsQueue } from './admin-notifications-queue'
import { AlertRowList } from './alert-row-list'
import { SectionDrawer } from './section-drawer'
import type { AdminAlertRow } from '../queries/admin-operations'
import type { AdminQueueNotification } from '../queries/admin-queue-notifications'

/**
 * Los cinco drawers de detalle que no existían antes del rediseño del mockup:
 * avisos sin leer (solo notificaciones, sin las filas de vehículo que ya
 * tiene "cola"), trabados, por vencer, antigüedad y qué documento falta más.
 * Las tres últimas comparten `AlertRowList` porque mezclan buckets — no son
 * "cola" ni "tercero" puros.
 */
export function AdminInsightDrawers({
  notifications,
  notificationsTotal,
  staleRows,
  byAge,
  byDocument,
}: {
  notifications: AdminQueueNotification[]
  notificationsTotal: number
  staleRows: AdminAlertRow[]
  byAge: AdminAlertRow[]
  byDocument: AdminAlertRow[]
}) {
  return (
    <>
      <SectionDrawer id="avisos" title="Avisos sin leer">
        <AdminNotificationsQueue
          notifications={notifications}
          total={notificationsTotal}
        />
      </SectionDrawer>

      <SectionDrawer
        id="trabados"
        title="Pasados del límite de su estado"
        href="/logistica"
      >
        <AlertRowList
          rows={staleRows}
          emptyIcon={<Clock size={32} />}
          emptyTitle="Nada trabado"
          emptyDescription="Ningún vehículo superó el límite de días de su estado actual."
        />
      </SectionDrawer>

      <SectionDrawer
        id="antiguedad"
        title="Antigüedad de lo trabado"
        href="/logistica"
      >
        <AlertRowList
          rows={byAge}
          emptyIcon={<History size={32} />}
          emptyTitle="Nada bloqueado"
          emptyDescription="Ningún vehículo bloqueado por un documento pendiente."
        />
      </SectionDrawer>

      <SectionDrawer
        id="bloqueos"
        title="Qué documento falta más"
        href="/logistica"
      >
        <AlertRowList
          rows={byDocument}
          emptyIcon={<Bell size={32} />}
          emptyTitle="Nada bloqueado"
          emptyDescription="Ningún vehículo bloqueado por un documento pendiente."
        />
      </SectionDrawer>
    </>
  )
}
