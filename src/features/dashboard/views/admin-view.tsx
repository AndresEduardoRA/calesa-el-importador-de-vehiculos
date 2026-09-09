import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import type { Profile } from '@/types/database'
import { OperationsOverview } from '../components/operations-overview'
import { PanelHero } from '../components/panel-hero'
import { buildAdminWorkQueue } from '../lib/admin-work-queue'
import { buildAdminHeadline } from '../lib/panel-headline'
import { getAdminOperations } from '../queries/admin-operations'
import { getAdminQueueNotifications } from '../queries/admin-queue-notifications'

/**
 * Perspectiva ADMIN: titular con el estado de la logística + la fila de KPI,
 * las tarjetas de insight y "Lo más urgente" (`OperationsOverview`), que
 * reemplazan a las tarjetas de cola/tercero/alertas que antes iban inline —
 * ahora viven en sus drawers, montados por el propio `OperationsOverview`.
 * El tipo de cambio, que era el elemento principal antes de eso, se mudó al
 * topbar (`ExchangeRateWidget`).
 *
 * Todo sale de **una sola** lectura de vehículos (`getAdminOperations`) más
 * las notificaciones operativas sin leer; la partición entre buckets y el
 * colapso de notificaciones los decide `buildAdminWorkQueue`, que es donde
 * está documentada la regla de deduplicación.
 *
 * `OperationsOverview` lo comparte con el inicio de owner, que muestra lo
 * mismo más sus márgenes y su plata comprometida (`FinanceCards`).
 */
export async function AdminDashboard({ profile }: { profile: Profile }) {
  const [operations, queueNotifications] = await Promise.all([
    getAdminOperations(),
    getAdminQueueNotifications(profile.id),
  ])

  const queue = buildAdminWorkQueue(
    operations.rows,
    queueNotifications.notifications,
  )

  const blockedRows = [...queue.cola, ...queue.tercero]
  const staleCount = operations.rows.filter((r) =>
    r.signals.some((s) => s.kind === 'stale'),
  ).length

  const { titular, bajada } = operations.hasLogisticsAccess
    ? buildAdminHeadline(blockedRows, staleCount)
    : {
        titular: 'Sin acceso a la logística.',
        bajada:
          'Tu perspectiva actual no incluye la lectura de logística, así que no hay nada que mostrar acá.',
      }

  return (
    <div className="flex flex-col gap-8">
      <PanelHero
        titular={titular}
        bajada={bajada}
        cta={
          <Link
            href="/logistica"
            className="btn btn-copper shrink-0 gap-2 rounded-full"
          >
            Ir a Logística <ArrowUpRight size={15} />
          </Link>
        }
      />

      <OperationsOverview
        operations={operations}
        queue={queue}
        notificationsTotal={queueNotifications.total}
      />
    </div>
  )
}
