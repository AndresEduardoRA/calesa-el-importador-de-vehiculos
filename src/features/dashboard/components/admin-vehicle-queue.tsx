import { EmptyState } from '@/components/ui/ui'
import { AdminVehicleCard } from './admin-vehicle-card'
import type { WorkBucket } from '@/features/dashboard/lib/admin-work-queue'
import type { AdminAlertRow } from '@/features/dashboard/queries/admin-operations'

/**
 * Lista de tarjetas de vehículo de **un** bloque accionable. Se usa dos veces
 * en el inicio de admin —"Cola de trabajo" y "Esperando a un tercero"— porque
 * es el mismo concern con distinto copy; la partición entre ambos la decide
 * `buildAdminWorkQueue`, no este componente.
 */
export function AdminVehicleQueue({
  title,
  rows,
  bucket,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  notifCountByVehicle,
  children,
}: {
  title: string
  rows: AdminAlertRow[]
  bucket: WorkBucket
  emptyIcon: React.ReactNode
  emptyTitle: string
  emptyDescription: string
  notifCountByVehicle: Record<string, number>
  /** Contenido extra bajo las tarjetas (la sección de notificaciones). */
  children?: React.ReactNode
}) {
  const isEmpty = rows.length === 0 && children == null

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {rows.length > 0 && (
          <span className="text-xs text-(--color-ink-faint)">
            {rows.length} {rows.length === 1 ? 'vehículo' : 'vehículos'}
          </span>
        )}
      </div>

      {isEmpty ? (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={emptyDescription}
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const notifCount = notifCountByVehicle[row.vehicleId] ?? 0
            return (
              <AdminVehicleCard
                key={row.vehicleId}
                row={row}
                bucket={bucket}
                {...(notifCount > 0 ? { notifCount } : {})}
              />
            )
          })}
          {children}
        </div>
      )}
    </section>
  )
}
