import type { Profile } from '@/types/database'
import { FinanceCards } from '../components/finance-cards'
import { OperationsOverview } from '../components/operations-overview'
import { PanelHero } from '../components/panel-hero'
import { SectionDrawerButton } from '../components/section-drawer'
import { buildAdminWorkQueue } from '../lib/admin-work-queue'
import { buildOwnerHeadline } from '../lib/panel-headline'
import { getAdminOperations } from '../queries/admin-operations'
import { getAdminQueueNotifications } from '../queries/admin-queue-notifications'
import { getOwnerCommittedMoney } from '../queries/owner-committed'
import { getOwnerMargins } from '../queries/owner-margins'

/**
 * Perspectiva DUEÑO: lo mismo que ve admin (`OperationsOverview`) más lo
 * suyo — los márgenes de los vehículos cerrados en el mes y la plata
 * comprometida (`FinanceCards`). El tipo de cambio se mudó al topbar, igual
 * que en admin.
 *
 * El titular es distinto del de admin: acá lidera la plata (ganancia del mes
 * + plata comprometida), no la logística — `buildOwnerHeadline` cae al
 * titular operativo solo cuando faltan los dos permisos de plata.
 *
 * Los dos bloques propios se **omiten enteros** cuando falta el permiso que
 * los habilita (`logistics.margin.read` y `logistics.read.all`): un bloque de
 * plata vacío o en cero se lee como un dato, y sería falso.
 */
export async function OwnerDashboard({ profile }: { profile: Profile }) {
  const [operations, queueNotifications, margins, committed] =
    await Promise.all([
      getAdminOperations(),
      getAdminQueueNotifications(profile.id),
      getOwnerMargins(),
      getOwnerCommittedMoney(),
    ])

  const queue = buildAdminWorkQueue(
    operations.rows,
    queueNotifications.notifications,
  )

  const { titular, bajada } = buildOwnerHeadline(margins, committed)

  return (
    <div className="flex flex-col gap-8">
      <PanelHero
        titular={titular}
        bajada={bajada}
        cta={
          margins.hasMarginAccess ? (
            <SectionDrawerButton
              id="margenes"
              label="Ver cerrados del mes"
              variant="hero"
            />
          ) : undefined
        }
      />

      <FinanceCards margins={margins} committed={committed} />

      <OperationsOverview
        operations={operations}
        queue={queue}
        notificationsTotal={queueNotifications.total}
      />
    </div>
  )
}
