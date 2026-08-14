'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Wallet } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { DataTable, type Column } from '@/components/ui/table'
import { EmptyState } from '@/components/ui/ui'
import { fmtUsd } from '@/lib/utils'
import { vehicleHref } from '@/features/dashboard/lib/admin-alert-display'
import type {
  CommittedVehicleRow,
  OwnerCommittedMoney,
} from '@/features/dashboard/queries/owner-committed'

const PAGE_SIZE = 10

const COLUMNS: Column<CommittedVehicleRow>[] = [
  {
    key: 'vehiculo',
    header: 'Vehículo',
    cell: (row) => (
      <div className="min-w-0">
        <Link
          href={vehicleHref(row.vehicleId)}
          className="block truncate font-medium hover:text-(--color-copper)"
        >
          {row.name}
        </Link>
        <span className="badge mt-1 inline-block">Lote {row.lot}</span>
      </div>
    ),
  },
  {
    key: 'externo',
    header: 'Externo',
    nowrap: true,
    variant: 'soft',
    cell: (row) => <span className="tabular">{fmtUsd(row.externalUsd)}</span>,
  },
  {
    key: 'interno',
    header: 'Interno',
    nowrap: true,
    variant: 'soft',
    cell: (row) => <span className="tabular">{fmtUsd(row.internalUsd)}</span>,
  },
  {
    key: 'total',
    header: 'Total',
    nowrap: true,
    cell: (row) => (
      <span className="tabular font-semibold">{fmtUsd(row.totalUsd)}</span>
    ),
  },
]

/**
 * Detalle de "Plata comprometida" dentro del drawer: en qué vehículos está esa
 * plata. La sección no tiene página propia, así que el desglose por vehículo
 * solo existe acá.
 *
 * Filtra y pagina en memoria sobre `byVehicle`, que ya llega por props (los 100
 * de mayor gasto). Las mismas advertencias de la tarjeta se repiten al pie: el
 * número sigue siendo un proxy, verlo desglosado no lo vuelve contable.
 */
export function OwnerCommittedDetail({ data }: { data: OwnerCommittedMoney }) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return data.byVehicle
    }
    return data.byVehicle.filter(
      (row) =>
        row.name.toLowerCase().includes(q) || row.lot.toLowerCase().includes(q),
    )
  }, [data.byVehicle, query])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, totalPages)
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-(--color-line) px-4 py-3">
        <span className="text-sm text-(--color-ink-soft)">
          Total comprometido
        </span>
        <span className="tabular text-xl font-semibold text-(--color-copper)">
          {fmtUsd(data.totalUsd)}
        </span>
      </div>

      <ListSearch
        value={query}
        onChange={(next) => {
          setPage(1)
          setQuery(next)
        }}
        placeholder="Buscar por vehículo o lote…"
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Wallet size={32} />}
          title="Sin resultados"
          description="Ningún vehículo con gasto coincide con la búsqueda."
        />
      ) : (
        <>
          <DataTable
            columns={COLUMNS}
            rows={visible}
            rowKey={(row) => row.vehicleId}
          />
          <SimplePagination
            page={current}
            totalPages={totalPages}
            onChange={setPage}
          />
        </>
      )}

      <p className="text-xs text-(--color-ink-faint)">
        Gastos ya registrados en vehículos sin venta registrada. No descuenta
        los pagos recibidos ni incluye compromisos futuros.
      </p>

      {data.vehiclesTruncated && (
        <p className="text-xs text-(--color-ink-faint)">
          Mostrando los {data.byVehicle.length} vehículos de mayor gasto; el
          total de arriba los suma todos.
        </p>
      )}

      {data.truncated && (
        <p className="text-xs text-(--color-ink-faint)">
          Hay más gastos de los que se sumaron acá: el total está incompleto.
        </p>
      )}
    </div>
  )
}
