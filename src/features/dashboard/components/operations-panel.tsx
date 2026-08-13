import { Hourglass, Inbox, Lock } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { AdminAlertsTable } from './admin-alerts-table'
import { AdminNotificationsQueue } from './admin-notifications-queue'
import { AdminVehicleQueue } from './admin-vehicle-queue'
import type { AdminWorkQueue } from '../lib/admin-work-queue'
import type { AdminOperationsData } from '../queries/admin-operations'

/**
 * Los tres bloques de operación: cola de trabajo (con las notificaciones sin
 * leer), "esperando a un tercero" y la tabla de alertas.
 *
 * Nació dentro de `admin-view.tsx` y se extrajo cuando el inicio de owner pasó
 * a mostrar lo mismo — de ahí el nombre neutro: ya no es solo de admin. La
 * extracción fue movimiento de JSX, sin cambios de lógica ni de props de los
 * componentes `Admin*` que orquesta.
 *
 * La partición entre los dos primeros bloques y el colapso de notificaciones
 * los decide `buildAdminWorkQueue`, que es donde está documentada la regla de
 * deduplicación. Acá solo se reparte lo ya resuelto.
 *
 * Devuelve items de grid (`lg:col-span-*`), así que va renderizado
 * directamente dentro del `grid lg:grid-cols-3` de la vista.
 */
export function OperationsPanel({
  operations,
  queue,
  notificationsTotal,
}: {
  operations: AdminOperationsData
  queue: AdminWorkQueue
  /** No leídas operativas antes del tope de la consulta. */
  notificationsTotal: number
}) {
  if (!operations.hasLogisticsAccess) {
    return (
      <div className="lg:col-span-3">
        <EmptyState
          icon={<Lock size={32} />}
          title="Sin acceso a la logística"
          description="Tu perspectiva actual no incluye la lectura de logística, así que no hay cola de trabajo ni alertas que mostrar."
        />
      </div>
    )
  }

  return (
    <>
      <div className="lg:col-span-2">
        <AdminVehicleQueue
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
      </div>

      <div>
        <AdminVehicleQueue
          title="Esperando a un tercero"
          rows={queue.tercero}
          bucket="tercero"
          notifCountByVehicle={queue.notifCountByVehicle}
          emptyIcon={<Hourglass size={32} />}
          emptyTitle="Nadie esperando"
          emptyDescription="Ningún vehículo bloqueado por un documento que falta."
        />
      </div>

      <div className="lg:col-span-3">
        <AdminAlertsTable
          rows={queue.alerts}
          truncated={operations.truncated}
          scanTruncated={operations.scanTruncated}
        />
      </div>
    </>
  )
}
