import type { Profile } from '@/types/database'
import { ExchangeRateCard } from '../components/exchange-rate-card'
import { OperationsPanel } from '../components/operations-panel'
import { OwnerCommittedCard } from '../components/owner-committed-card'
import { OwnerMonthMargins } from '../components/owner-month-margins'
import { buildAdminWorkQueue } from '../lib/admin-work-queue'
import { getAdminDashboardData } from '../queries/admin-dashboard'
import { getAdminOperations } from '../queries/admin-operations'
import { getAdminQueueNotifications } from '../queries/admin-queue-notifications'
import { getOwnerCommittedMoney } from '../queries/owner-committed'
import { getOwnerMargins } from '../queries/owner-margins'

/**
 * Perspectiva DUEÑO: lo mismo que ve admin (tipo de cambio, cola de trabajo,
 * "esperando a un tercero" y alertas) más lo suyo — los márgenes de los
 * vehículos cerrados en el mes y la plata comprometida.
 *
 * `ExchangeRateCard` y `OperationsPanel` son los mismos componentes del inicio
 * de admin, no una reimplementación.
 *
 * Los dos bloques propios se **omiten enteros** cuando falta el permiso que los
 * habilita (`logistics.margin.read` y `logistics.read.all`): un panel de plata
 * vacío o en cero se lee como un dato, y sería falso.
 */
export async function OwnerDashboard({ profile }: { profile: Profile }) {
  const [{ settings }, operations, queueNotifications, margins, committed] =
    await Promise.all([
      getAdminDashboardData(),
      getAdminOperations(),
      getAdminQueueNotifications(profile.id),
      getOwnerMargins(),
      getOwnerCommittedMoney(),
    ])

  const queue = buildAdminWorkQueue(
    operations.rows,
    queueNotifications.notifications,
  )

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <ExchangeRateCard settings={settings} />

      {margins.hasMarginAccess && (
        <div className="lg:col-span-2">
          <OwnerMonthMargins
            rows={margins.rows}
            month={margins.month}
            totalMarginUsd={margins.totalMarginUsd}
            rowsWithoutPrice={margins.rowsWithoutPrice}
            truncated={margins.truncated}
          />
        </div>
      )}

      {committed.hasAccess && (
        <div>
          <OwnerCommittedCard data={committed} />
        </div>
      )}

      <OperationsPanel
        operations={operations}
        queue={queue}
        notificationsTotal={queueNotifications.total}
      />
    </div>
  )
}
