import Link from 'next/link'
import { ArrowUpRight, Truck } from 'lucide-react'
import { EmptyState, StatePill } from '@/components/ui/ui'
import { DataTable, type Column } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import {
  blockedSummary,
  customsHref,
  shipmentHref,
  tripSummary,
  vehicleHref,
} from '@/features/dashboard/lib/admin-alert-display'
import { workBucket } from '@/features/dashboard/lib/admin-work-queue'
import type { AdminAlertRow } from '@/features/dashboard/queries/admin-operations'

const BUCKET_LABEL = {
  cola: 'de nuestro lado',
  tercero: 'esperando a un tercero',
} as const

/**
 * Tabla de detalle de **todas** las filas con alguna señal: objeto, viaje,
 * antigüedad y depende-de.
 *
 * No es un tercer conjunto de vehículos: los bloques accionables de arriba son
 * particiones de estas mismas filas (ver `buildAdminWorkQueue`). Que un
 * vehículo bloqueado aparezca arriba como tarjeta y acá como fila es
 * deliberado —arriba *qué hacer*, acá *el estado completo*—, y la columna
 * "Depende de" marca a qué bloque pertenece para que se lea como el mismo
 * objeto y no como uno nuevo.
 */
export function AdminAlertsTable({
  rows,
  truncated,
  scanTruncated,
  fill = false,
  hideTitle = false,
  headerAction,
}: {
  rows: AdminAlertRow[]
  truncated: boolean
  scanTruncated: boolean
  /** Ver `AdminVehicleQueue`: alto del contenedor + scroll propio en desktop. */
  fill?: boolean
  /** Omitir el `<h2>` cuando el contenedor ya lo dice (el header del drawer). */
  hideTitle?: boolean
  /** El disparador del drawer de detalle, a la derecha del título. */
  headerAction?: React.ReactNode
}) {
  const columns: Column<AdminAlertRow>[] = [
    {
      key: 'objeto',
      header: 'Objeto',
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={vehicleHref(row.vehicleId)}
            className="block truncate font-medium hover:text-(--color-copper)"
          >
            {row.name}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="badge">Lote {row.lot}</span>
            <StatePill name={row.stateName} color={row.stateColor} />
          </div>
        </div>
      ),
    },
    {
      key: 'viaje',
      header: 'Viaje',
      variant: 'soft',
      cell: (row) => {
        const summary = tripSummary(row)
        const href = row.shipment
          ? shipmentHref(row.shipment.id)
          : row.customs
            ? customsHref(row.customs.id)
            : null
        return href ? (
          <Link
            href={href}
            className="inline-flex items-center gap-1 hover:text-(--color-copper)"
          >
            {summary} <ArrowUpRight size={12} className="shrink-0" />
          </Link>
        ) : (
          summary
        )
      },
    },
    {
      key: 'antiguedad',
      header: 'Antigüedad',
      nowrap: true,
      cell: (row) => (
        <div>
          <span
            className={
              row.staleThreshold > 0 && row.daysInState > row.staleThreshold
                ? 'font-semibold text-(--color-rust)'
                : ''
            }
          >
            {row.daysInState} d
          </span>
          {row.staleThreshold > 0 && (
            <span className="block text-xs text-(--color-ink-faint)">
              límite {row.staleThreshold} d
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'depende',
      header: 'Depende de',
      variant: 'soft',
      cell: (row) => {
        const summary = blockedSummary(row)
        const bucket = workBucket(row)
        if (!summary || !bucket) {
          return (
            <span className="text-(--color-ink-faint)">Nada bloqueado</span>
          )
        }
        return (
          <div className="min-w-0">
            <span>{summary}</span>
            <span className="block text-xs text-(--color-ink-faint)">
              {BUCKET_LABEL[bucket]}
            </span>
          </div>
        )
      },
    },
    {
      key: 'cta',
      header: '',
      nowrap: true,
      cell: (row) => (
        <Link
          href={vehicleHref(row.vehicleId)}
          className="btn btn-sm btn-ghost gap-1"
        >
          Abrir <ArrowUpRight size={13} />
        </Link>
      ),
    },
  ]

  return (
    <section className={cn('flex flex-col gap-3', fill && 'lg:h-full')}>
      {(!hideTitle || headerAction) && (
        <div className="flex shrink-0 items-center justify-between gap-2">
          {!hideTitle && <h2 className="font-semibold">Alertas</h2>}
          {headerAction}
        </div>
      )}

      <div
        className={cn(
          'space-y-3',
          fill && 'lg:min-h-0 lg:flex-1 lg:overflow-y-auto',
        )}
      >
        {rows.length === 0 ? (
          <EmptyState
            icon={<Truck size={32} />}
            title="Sin alertas de operación"
            description="Ningún vehículo trabado, con ETA cerca ni tributos por vencer."
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(row) => row.vehicleId}
            />
            {truncated && (
              <p className="text-center text-xs text-(--color-ink-faint)">
                Mostrando las {rows.length} alertas más severas.
              </p>
            )}
            {scanTruncated && (
              <p className="text-center text-xs text-(--color-ink-faint)">
                Hay más vehículos en fase logística de los que se revisaron acá
                —{' '}
                <Link href="/logistica" className="underline">
                  ver el tablero completo
                </Link>
                .
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
