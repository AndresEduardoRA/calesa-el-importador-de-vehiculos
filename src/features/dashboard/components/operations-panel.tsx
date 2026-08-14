import { Hourglass, Inbox, Lock } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import { AdminAlertsTable } from './admin-alerts-table'
import { AdminNotificationsQueue } from './admin-notifications-queue'
import { AdminVehicleQueue } from './admin-vehicle-queue'
import { SectionDrawer, SectionDrawerButton } from './section-drawer'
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
  queueHeight = '',
  alertsHeight = '',
}: {
  operations: AdminOperationsData
  queue: AdminWorkQueue
  /** No leídas operativas antes del tope de la consulta. */
  notificationsTotal: number
  /**
   * Alto en desktop de los dos bloques de cola y de la tabla de alertas, como
   * clases (`lg:h-[440px]`). Lo decide la vista porque cada perspectiva reparte
   * su pantalla distinto: admin fija el alto en el contenedor con `grid-rows` y
   * no pasa nada, owner —que tiene dos bloques más— los da uno por uno.
   */
  queueHeight?: string
  alertsHeight?: string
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
      <div className={cn('lg:col-span-2', queueHeight)}>
        <AdminVehicleQueue
          fill
          title="Cola de trabajo"
          rows={queue.cola}
          bucket="cola"
          notifCountByVehicle={queue.notifCountByVehicle}
          emptyIcon={<Inbox size={32} />}
          emptyTitle="Nada pendiente de tu lado"
          emptyDescription="No hay vehículos con documentos por revisar ni alertas sin leer."
          headerAction={
            <SectionDrawerButton id="cola" label="Ver la cola de trabajo" />
          }
        >
          <AdminNotificationsQueue
            notifications={queue.notifications}
            total={notificationsTotal}
          />
        </AdminVehicleQueue>
      </div>

      <div className={queueHeight}>
        <AdminVehicleQueue
          fill
          title="Esperando a un tercero"
          rows={queue.tercero}
          bucket="tercero"
          notifCountByVehicle={queue.notifCountByVehicle}
          emptyIcon={<Hourglass size={32} />}
          emptyTitle="Nadie esperando"
          emptyDescription="Ningún vehículo bloqueado por un documento que falta."
          headerAction={
            <SectionDrawerButton
              id="tercero"
              label="Ver lo que espera a un tercero"
            />
          }
        />
      </div>

      <div className={cn('lg:col-span-3', alertsHeight)}>
        <AdminAlertsTable
          fill
          rows={queue.alerts}
          truncated={operations.truncated}
          scanTruncated={operations.scanTruncated}
          headerAction={
            <SectionDrawerButton id="alertas" label="Ver todas las alertas" />
          }
        />
      </div>

      {/* Los drawers van fuera de la grilla: no son items del panel, se montan
          sobre él. El contenido es el mismo componente de la sección sin recorte
          de alto — el detalle es verla entera, no otra vista. */}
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
