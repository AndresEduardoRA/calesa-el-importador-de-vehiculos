import type { Profile } from '@/types/database'
import { ExchangeRateCard } from '../components/exchange-rate-card'
import { OperationsPanel } from '../components/operations-panel'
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
 *
 * `ExchangeRateCard` y `OperationsPanel` los comparte con el inicio de owner,
 * que muestra lo mismo más sus márgenes y su plata comprometida.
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
      <ExchangeRateCard settings={settings} />

      <OperationsPanel
        operations={operations}
        queue={queue}
        notificationsTotal={queueNotifications.total}
      />
    </div>
  )
}
