import { Wallet } from 'lucide-react'
import { Card, EmptyState } from '@/components/ui/ui'
import { cn, fmtUsd } from '@/lib/utils'
import type { OwnerCommittedMoney } from '@/features/dashboard/queries/owner-committed'

/**
 * "Plata comprometida": gastos ya registrados en vehículos sin venta.
 *
 * El subtexto no es decorativo — dice qué mide y qué no, porque el número es un
 * proxy y sin esa aclaración se leería como un dato contable. Las tres
 * limitaciones están documentadas en `getOwnerCommittedMoney`.
 */
export function OwnerCommittedCard({
  data,
  fill = false,
  headerAction,
}: {
  data: OwnerCommittedMoney
  /** Ver `AdminVehicleQueue`: alto del contenedor + scroll propio en desktop. */
  fill?: boolean
  /** El disparador del drawer de detalle, a la derecha del título. */
  headerAction?: React.ReactNode
}) {
  return (
    <section className={cn('flex flex-col gap-3', fill && 'lg:h-full')}>
      <div className="flex shrink-0 items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Wallet size={16} className="text-(--color-copper)" /> Plata
          comprometida
        </h2>
        {headerAction}
      </div>

      <div className={cn(fill && 'lg:min-h-0 lg:flex-1 lg:overflow-y-auto')}>
        {data.totalUsd === 0 && data.vehicleCount === 0 ? (
          <EmptyState
            icon={<Wallet size={32} />}
            title="Sin gastos registrados"
            description="Ningún vehículo sin venta tiene gastos cargados todavía."
          />
        ) : (
          <Card className="p-5">
            <p className="tabular text-3xl font-semibold text-(--color-copper)">
              {fmtUsd(data.totalUsd)}
            </p>
            <p className="mt-1 text-sm text-(--color-ink-soft)">
              en {data.vehicleCount}{' '}
              {data.vehicleCount === 1 ? 'vehículo' : 'vehículos'} sin venta
              registrada
            </p>

            <div className="mt-4 divide-y divide-(--color-line) text-sm">
              <div className="flex items-baseline justify-between gap-3 py-1.5">
                <span className="text-(--color-ink-faint)">Gasto externo</span>
                <span className="tabular font-medium">
                  {fmtUsd(data.externalUsd)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-1.5">
                <span className="text-(--color-ink-faint)">
                  Gasto interno (chapería propia)
                </span>
                <span className="tabular font-medium">
                  {fmtUsd(data.internalUsd)}
                </span>
              </div>
            </div>

            <p className="mt-4 text-xs text-(--color-ink-faint)">
              Gastos ya registrados en vehículos sin venta registrada. No
              descuenta los pagos recibidos ni incluye compromisos futuros.
            </p>

            {data.truncated && (
              <p className="mt-2 text-xs text-(--color-ink-faint)">
                Hay más gastos de los que se sumaron acá: el total está
                incompleto.
              </p>
            )}
          </Card>
        )}
      </div>
    </section>
  )
}
