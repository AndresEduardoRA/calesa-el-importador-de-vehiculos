import { Hourglass, Inbox } from 'lucide-react'
import { AdminAlertsTable } from './admin-alerts-table'
import { AdminNotificationsQueue } from './admin-notifications-queue'
import { AdminVehicleQueue } from './admin-vehicle-queue'
import { SectionDrawer } from './section-drawer'
import type { AdminWorkQueue } from '../lib/admin-work-queue'
import type { AdminOperationsData } from '../queries/admin-operations'

/**
 * Los tres drawers de detalle de "cola de trabajo", "esperando a un tercero" y
 * "alertas". Antes del rediseño del mockup (`docs/rediseno/dashboard.dc.html`)
 * este componente también renderizaba las tres tarjetas *inline* en el panel;
 * ese lugar ahora lo ocupan la fila de KPI y las tarjetas de insight
 * (`OperationsOverview`), así que acá solo quedan los drawers — de ahí el
 * cambio de nombre (era `OperationsPanel`).
 *
 * Nació dentro de `admin-view.tsx` y se extrajo cuando el inicio de owner pasó
 * a mostrar lo mismo. La partición entre cola/tercero y el colapso de
 * notificaciones los decide `buildAdminWorkQueue`, que es donde está
 * documentada la regla de deduplicación. Acá solo se monta el detalle de lo ya
 * resuelto — se renderiza fuera de cualquier grilla, como el resto de los
 * `SectionDrawer`.
 */
export function OperationsDrawers({
  operations,
  queue,
  notificationsTotal,
}: {
  operations: AdminOperationsData
  queue: AdminWorkQueue
  /** No leídas operativas antes del tope de la consulta. */
  notificationsTotal: number
}) {
  return (
    <>
      <SectionDrawer id="cola" title="Cola de trabajo" href="/logistica">
        <AdminVehicleQueue
          hideTitle
          title="Cola de trabajo"
          rows={queue.cola}
          bucket="cola"
          notifCountByVehicle={queue.notifCountByVehicle}
          emptyIcon={<Inbox size={32} />}
          emptyTitle="Nada pendiente de tu lado"
          emptyDescription="No hay vehículos con documentos por revisar ni alertas sin leer."
        >
          <AdminNotificationsQueue
            notifications={queue.notifications}
            total={notificationsTotal}
          />
        </AdminVehicleQueue>
      </SectionDrawer>

      <SectionDrawer
        id="tercero"
        title="Esperando a un tercero"
        href="/logistica"
        size="lg"
      >
        <AdminVehicleQueue
          hideTitle
          title="Esperando a un tercero"
          rows={queue.tercero}
          bucket="tercero"
          notifCountByVehicle={queue.notifCountByVehicle}
          emptyIcon={<Hourglass size={32} />}
          emptyTitle="Nadie esperando"
          emptyDescription="Ningún vehículo bloqueado por un documento que falta."
        />
      </SectionDrawer>

      <SectionDrawer id="alertas" title="Alertas" href="/logistica">
        <AdminAlertsTable
          hideTitle
          rows={queue.alerts}
          truncated={operations.truncated}
          scanTruncated={operations.scanTruncated}
        />
      </SectionDrawer>
    </>
  )
}
