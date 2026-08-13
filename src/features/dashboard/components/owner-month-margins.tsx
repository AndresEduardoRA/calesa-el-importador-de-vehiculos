import Link from 'next/link'
import { Scale } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { DataTable, type Column } from '@/components/ui/table'
import { fmtDate, fmtUsd } from '@/lib/utils'
import { monthLabel } from '@/features/dashboard/lib/bolivia-month'
import { vehicleHref } from '@/features/dashboard/lib/admin-alert-display'
import type { ClosedSaleMargin } from '@/features/dashboard/queries/owner-margins'

/**
 * Tono de un monto derivado, con la misma convención que `margin-card.tsx`:
 * verde si dejó plata, rojo si no, apagado cuando no se puede calcular.
 */
function tone(value: number | null): string {
  if (value == null) {
    return 'text-(--color-ink-faint)'
  }
  return value >= 0 ? 'text-(--color-pine)' : 'text-(--color-rust)'
}

/** Encabezado de dos líneas: el nombre de la columna y su fórmula. */
function header(title: string, formula: string) {
  return (
    <span className="block">
      {title}
      <span className="block text-[10px] font-normal text-(--color-ink-faint)">
        {formula}
      </span>
    </span>
  )
}

/**
 * Vehículos cerrados (con venta registrada) en el mes en curso.
 *
 * Los dos números derivados llevan su fórmula en el encabezado a propósito.
 * `margin-card.tsx` los llama "Desviación presupuestaria" y "Margen real", y
 * advierte explícitamente contra una etiqueta genérica "margen" que los
 * confunda; acá se usan los nombres pedidos para este panel ("Margen" y
 * "Ganancia") y la fórmula debajo evita justamente esa confusión. Los montos
 * son los mismos del RPC `get_vehicle_margin`, no una re-derivación.
 *
 * Los nulos se escriben explícitos y nunca caen en el `'—'` de `fmtUsd` ni en
 * `$0`: un cero acá se leería como "no ganamos nada", que es una afirmación
 * distinta de "no se puede calcular".
 */
export function OwnerMonthMargins({
  rows,
  month,
  totalMarginUsd,
  rowsWithoutPrice,
  truncated,
}: {
  rows: ClosedSaleMargin[]
  month: string
  totalMarginUsd: number
  rowsWithoutPrice: number
  truncated: boolean
}) {
  const label = monthLabel(month)

  const columns: Column<ClosedSaleMargin>[] = [
    {
      key: 'vehiculo',
      header: 'Vehículo',
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={vehicleHref(row.vehicleId)}
            className="block truncate font-medium hover:text-(--color-copper)"
          >
            {row.vehicleName}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="badge">Lote {row.lot}</span>
            <span className="text-xs text-(--color-ink-faint)">
              {fmtDate(row.saleDate)}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'cotizado',
      header: 'Cotizado',
      nowrap: true,
      cell: (row) =>
        row.quotedTotalUsd != null ? (
          <span className="tabular">{fmtUsd(row.quotedTotalUsd)}</span>
        ) : (
          <span className="text-(--color-ink-faint)">
            Sin cotización activa
          </span>
        ),
    },
    {
      key: 'costo',
      header: 'Costo real',
      nowrap: true,
      cell: (row) => (
        <div>
          <span className="tabular font-medium">{fmtUsd(row.realCostUsd)}</span>
          <span className="block text-xs text-(--color-ink-faint)">
            ext. {fmtUsd(row.realExternalUsd)} · int.{' '}
            {fmtUsd(row.realInternalUsd)}
          </span>
        </div>
      ),
    },
    {
      key: 'margen',
      header: header('Margen', 'cotizado − costo real'),
      nowrap: true,
      cell: (row) =>
        row.costVarianceUsd != null ? (
          <span
            className={`tabular font-semibold ${tone(row.costVarianceUsd)}`}
          >
            {fmtUsd(row.costVarianceUsd)}
          </span>
        ) : (
          <span className="text-(--color-ink-faint)">
            Sin cotización activa
          </span>
        ),
    },
    {
      key: 'ganancia',
      header: header('Ganancia', 'venta − costo real'),
      nowrap: true,
      cell: (row) =>
        row.marginUsd != null ? (
          <div>
            <span className={`tabular font-semibold ${tone(row.marginUsd)}`}>
              {fmtUsd(row.marginUsd)}
            </span>
            <span className="block text-xs text-(--color-ink-faint)">
              vendido en {fmtUsd(row.salePriceUsd)}
            </span>
          </div>
        ) : (
          <span className="text-(--color-ink-faint)">Sin precio de venta</span>
        ),
    },
  ]

  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 font-semibold">
        <Scale size={16} className="text-(--color-copper)" /> Cerrados de{' '}
        {label}
      </h2>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Scale size={32} />}
          title={`Sin ventas cerradas en ${label}`}
          description="Todavía no hay ningún vehículo con venta registrada este mes."
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => row.vehicleId}
          />

          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-(--color-line) px-4 py-3">
            <span className="text-sm text-(--color-ink-soft)">
              Ganancia de {label}
            </span>
            <span
              className={`tabular text-xl font-semibold ${tone(totalMarginUsd)}`}
            >
              {fmtUsd(totalMarginUsd)}
            </span>
          </div>

          {rowsWithoutPrice > 0 && (
            <p className="text-xs text-(--color-ink-faint)">
              {rowsWithoutPrice}{' '}
              {rowsWithoutPrice === 1
                ? 'venta queda fuera del total porque no tiene'
                : 'ventas quedan fuera del total porque no tienen'}{' '}
              precio cargado.
            </p>
          )}

          {truncated && (
            <p className="text-xs text-(--color-ink-faint)">
              Mostrando las {rows.length} ventas más recientes del mes.
            </p>
          )}
        </>
      )}
    </section>
  )
}
