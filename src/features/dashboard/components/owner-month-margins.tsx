import { Scale } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { DataTable } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { monthLabel } from '@/features/dashboard/lib/bolivia-month'
import { MARGIN_COLUMNS } from './owner-margin-columns'
import { OwnerMarginsSummary } from './owner-margins-summary'
import type { ClosedSaleMargin } from '@/features/dashboard/queries/owner-margins'

/**
 * Vehículos cerrados (con venta registrada) en el mes en curso.
 *
 * Las columnas viven en `owner-margin-columns.tsx` y el total en
 * `owner-margins-summary.tsx`: el detalle del drawer muestra la misma tabla con
 * buscador y paginador, y las dos vistas tienen que decir lo mismo.
 */
export function OwnerMonthMargins({
  rows,
  month,
  totalMarginUsd,
  rowsWithoutPrice,
  truncated,
  fill = false,
  headerAction,
}: {
  rows: ClosedSaleMargin[]
  month: string
  totalMarginUsd: number
  rowsWithoutPrice: number
  truncated: boolean
  /** Ver `AdminVehicleQueue`: alto del contenedor + scroll propio en desktop. */
  fill?: boolean
  /** El disparador del drawer de detalle, a la derecha del título. */
  headerAction?: React.ReactNode
}) {
  const label = monthLabel(month)

  return (
    <section className={cn('flex flex-col gap-3', fill && 'lg:h-full')}>
      <div className="flex shrink-0 items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Scale size={16} className="text-(--color-copper)" /> Cerrados de{' '}
          {label}
        </h2>
        {headerAction}
      </div>

      <div
        className={cn(
          'space-y-3',
          fill && 'lg:min-h-0 lg:flex-1 lg:overflow-y-auto',
        )}
      >
        {rows.length === 0 ? (
          <EmptyState
            icon={<Scale size={32} />}
            title={`Sin ventas cerradas en ${label}`}
            description="Todavía no hay ningún vehículo con venta registrada este mes."
          />
        ) : (
          <>
            <DataTable
              columns={MARGIN_COLUMNS}
              rows={rows}
              rowKey={(row) => row.vehicleId}
            />

            <OwnerMarginsSummary
              label={label}
              totalMarginUsd={totalMarginUsd}
              rowsWithoutPrice={rowsWithoutPrice}
              truncated={truncated}
              shownRows={rows.length}
            />
          </>
        )}
      </div>
    </section>
  )
}
