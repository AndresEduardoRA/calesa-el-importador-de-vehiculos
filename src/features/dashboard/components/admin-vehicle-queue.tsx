import { EmptyState } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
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
  fill = false,
  hideTitle = false,
  headerAction,
  children,
}: {
  title: string
  rows: AdminAlertRow[]
  bucket: WorkBucket
  emptyIcon: React.ReactNode
  emptyTitle: string
  emptyDescription: string
  notifCountByVehicle: Record<string, number>
  /**
   * Ocupar el alto del contenedor y scrollear por dentro (el panel de inicio,
   * cuyas secciones tienen alto fijo en desktop). Sin él la sección crece con su
   * contenido: es lo que corresponde en móvil y dentro del drawer, donde el
   * contenedor ya scrollea y un segundo scroll anidado sobraría.
   */
  fill?: boolean
  /**
   * Omitir el `<h2>` cuando el contenedor ya lo dice (el header del drawer). El
   * contador se queda: ahí sí aporta.
   */
  hideTitle?: boolean
  /** El disparador del drawer de detalle, a la derecha del título. */
  headerAction?: React.ReactNode
  /** Contenido extra bajo las tarjetas (la sección de notificaciones). */
  children?: React.ReactNode
}) {
  const isEmpty = rows.length === 0 && children == null

  return (
    <section className={cn('flex flex-col gap-3', fill && 'lg:h-full')}>
      <div className="flex shrink-0 items-center justify-between gap-2">
        {!hideTitle && <h2 className="font-semibold">{title}</h2>}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {rows.length > 0 && (
            <span className="text-xs text-(--color-ink-faint)">
              {rows.length} {rows.length === 1 ? 'vehículo' : 'vehículos'}
            </span>
          )}
          {headerAction}
        </div>
      </div>

      <div className={cn(fill && 'lg:min-h-0 lg:flex-1 lg:overflow-y-auto')}>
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
      </div>
    </section>
  )
}
