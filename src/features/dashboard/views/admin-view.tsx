import { Hourglass, Inbox, Lock } from 'lucide-react'
import { Card, EmptyState } from '@/components/ui/ui'
import { DollarInputs } from '@/features/configuracion/components/subs/dollar-inputs'
import type { Profile } from '@/types/database'
import { AdminAlertsTable } from '../components/admin-alerts-table'
import { AdminNotificationsQueue } from '../components/admin-notifications-queue'
import { AdminVehicleQueue } from '../components/admin-vehicle-queue'
import { buildAdminWorkQueue } from '../lib/admin-work-queue'
import { getAdminDashboardData } from '../queries/admin-dashboard'
import { getAdminOperations } from '../queries/admin-operations'
import { getAdminQueueNotifications } from '../queries/admin-queue-notifications'

/**
 * Perspectiva ADMIN: el tipo de cambio como elemento principal y, alrededor,
 * la cola de trabajo, "esperando a un tercero" y la tabla de alertas.
 *
 * Los tres bloques de abajo salen de **una sola** lectura de vehículos
 * (`getAdminOperations`) más las notificaciones operativas sin leer; la
 * partición entre ellos y el colapso de notificaciones los decide
 * `buildAdminWorkQueue`, que es donde está documentada la regla de
 * deduplicación.
 */
export async function AdminDashboard({ profile }: { profile: Profile }) {
  const [{ settings }, operations, queueNotifications] = await Promise.all([
    getAdminDashboardData(),
    getAdminOperations(),
    getAdminQueueNotifications(profile.id),
  ])

  const queue = buildAdminWorkQueue(
    operations.rows,
    queueNotifications.notifications,
  )

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Tipo de cambio: el dato que se actualiza a diario, en grande y arriba. */}
      <Card className="p-5 lg:col-span-3 lg:p-6">
        {settings ? (
          <DollarInputs
            scale="hero"
            initialOfficial={settings.quote_official_dollar}
            initialBlue={settings.quote_blue_dollar}
            exchangeMode={
              (settings.quote_exchange_mode as 'official' | 'blue' | 'both') ??
              'both'
            }
          />
        ) : (
          <p className="text-sm text-(--color-ink-faint)">
            Sin configuración de dólar.
          </p>
        )}
      </Card>

      {!operations.hasLogisticsAccess ? (
        <div className="lg:col-span-3">
          <EmptyState
            icon={<Lock size={32} />}
            title="Sin acceso a la logística"
            description="Tu perspectiva actual no incluye la lectura de logística, así que no hay cola de trabajo ni alertas que mostrar."
          />
        </div>
      ) : (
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
                total={queueNotifications.total}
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
      )}
    </div>
  )
}
