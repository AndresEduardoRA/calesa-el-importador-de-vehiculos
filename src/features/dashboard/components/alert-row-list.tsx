import { EmptyState } from '@/components/ui/ui'
import { AdminVehicleCard } from './admin-vehicle-card'
import { workBucket } from '../lib/admin-work-queue'
import type { AdminAlertRow } from '../queries/admin-operations'

/**
 * Lista genérica de tarjetas de vehículo para un recorte que **mezcla**
 * buckets — antigüedad, documento, trabados, por vencer — a diferencia de
 * `AdminVehicleQueue`, que renderiza un solo bucket a la vez y por eso puede
 * fijar su CTA. Acá el bucket se recalcula fila por fila con `workBucket()`.
 *
 * Vive solo dentro de un `SectionDrawer`: estas vistas no tienen tarjeta
 * propia en el panel, son el detalle de una de las tarjetas de insight.
 */
export function AlertRowList({
  rows,
  emptyIcon,
  emptyTitle,
  emptyDescription,
}: {
  rows: AdminAlertRow[]
  emptyIcon: React.ReactNode
  emptyTitle: string
  emptyDescription: string
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyTitle}
        description={emptyDescription}
      />
    )
  }

  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <AdminVehicleCard
          key={row.vehicleId}
          row={row}
          bucket={workBucket(row)}
        />
      ))}
    </div>
  )
}
