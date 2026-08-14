import type { Profile } from '@/types/database'
import { OperationsPanel } from '../components/operations-panel'
import { OwnerCommittedCard } from '../components/owner-committed-card'
import { OwnerCommittedDetail } from '../components/owner-committed-detail'
import { OwnerMarginsDetail } from '../components/owner-margins-detail'
import { OwnerMonthMargins } from '../components/owner-month-margins'
import {
  SectionDrawer,
  SectionDrawerButton,
} from '../components/section-drawer'
import { monthLabel } from '../lib/bolivia-month'
import { buildAdminWorkQueue } from '../lib/admin-work-queue'
import { getAdminOperations } from '../queries/admin-operations'
import { getAdminQueueNotifications } from '../queries/admin-queue-notifications'
import { getOwnerCommittedMoney } from '../queries/owner-committed'
import { getOwnerMargins } from '../queries/owner-margins'

/**
 * Perspectiva DUEÑO: lo mismo que ve admin (cola de trabajo, "esperando a un
 * tercero" y alertas) más lo suyo — los márgenes de los vehículos cerrados en el
 * mes y la plata comprometida. El tipo de cambio se mudó al topbar, igual que en
 * admin.
 *
 * `OperationsPanel` es el mismo componente del inicio de admin, no una
 * reimplementación.
 *
 * Los dos bloques propios se **omiten enteros** cuando falta el permiso que los
 * habilita (`logistics.margin.read` y `logistics.read.all`): un panel de plata
 * vacío o en cero se lee como un dato, y sería falso.
 *
 * A diferencia de admin, acá el alto se fija bloque por bloque en vez de repartir
 * el viewport: son cinco secciones, y meterlas todas en una pantalla dejaría a
 * cada tabla con cuatro filas visibles. El panel conserva ~una pantalla de
 * scroll a cambio de que cada bloque se lea. En móvil el alto vuelve a ser
 * natural.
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

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {margins.hasMarginAccess && (
        <div className="lg:col-span-2 lg:h-[380px]">
          <OwnerMonthMargins
            fill
            rows={margins.rows}
            month={margins.month}
            totalMarginUsd={margins.totalMarginUsd}
            rowsWithoutPrice={margins.rowsWithoutPrice}
            truncated={margins.truncated}
            headerAction={
              <SectionDrawerButton
                id="margenes"
                label="Ver los cerrados del mes"
              />
            }
          />
        </div>
      )}

      {committed.hasAccess && (
        <div className="lg:h-[380px]">
          <OwnerCommittedCard
            fill
            data={committed}
            headerAction={
              <SectionDrawerButton
                id="comprometida"
                label="Ver la plata comprometida"
              />
            }
          />
        </div>
      )}

      <OperationsPanel
        operations={operations}
        queue={queue}
        notificationsTotal={queueNotifications.total}
        queueHeight="lg:h-[440px]"
        alertsHeight="lg:h-[360px]"
      />

      {/* Ninguna de estas dos secciones tiene página propia, así que sus drawers
          no llevan pie: el detalle ampliado —con buscador y paginador— vive acá
          adentro porque es el único lugar donde existe. */}
      {margins.hasMarginAccess && (
        <SectionDrawer
          id="margenes"
          title={`Cerrados de ${monthLabel(margins.month)}`}
        >
          <OwnerMarginsDetail
            rows={margins.rows}
            label={monthLabel(margins.month)}
            totalMarginUsd={margins.totalMarginUsd}
            rowsWithoutPrice={margins.rowsWithoutPrice}
            truncated={margins.truncated}
          />
        </SectionDrawer>
      )}

      {committed.hasAccess && (
        <SectionDrawer id="comprometida" title="Plata comprometida" size="xl">
          <OwnerCommittedDetail data={committed} />
        </SectionDrawer>
      )}
    </div>
  )
}
