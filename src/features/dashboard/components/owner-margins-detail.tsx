'use client'

import { useMemo, useState } from 'react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { DataTable } from '@/components/ui/table'
import { EmptyState } from '@/components/ui/ui'
import { Scale } from 'lucide-react'
import { MARGIN_COLUMNS } from './owner-margin-columns'
import { OwnerMarginsSummary } from './owner-margins-summary'
import type { ClosedSaleMargin } from '@/features/dashboard/queries/owner-margins'

const PAGE_SIZE = 10

/**
 * Detalle de "Cerrados del mes" dentro del drawer. La sección no tiene página
 * propia —no hay listado de ventas en la app—, así que este es el único lugar
 * donde la tabla se ve completa.
 *
 * Filtra y pagina **en memoria**: las filas ya llegan por props (40 como mucho,
 * el tope de `getOwnerMargins`), así que no hay nada que ir a buscar. El total
 * del mes es el de todas las ventas y no se recalcula con el filtro: es el
 * número del panel, no la suma de lo que se ve.
 */
export function OwnerMarginsDetail({
  rows,
  label,
  totalMarginUsd,
  rowsWithoutPrice,
  truncated,
}: {
  rows: ClosedSaleMargin[]
  label: string
  totalMarginUsd: number
  rowsWithoutPrice: number
  truncated: boolean
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return rows
    }
    return rows.filter(
      (row) =>
        row.vehicleName.toLowerCase().includes(q) ||
        row.lot.toLowerCase().includes(q),
    )
  }, [rows, query])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, totalPages)
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  return (
    <div className="space-y-3">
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
          icon={<Scale size={32} />}
          title="Sin resultados"
          description="Ninguna venta del mes coincide con la búsqueda."
        />
      ) : (
        <>
          <DataTable
            columns={MARGIN_COLUMNS}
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

      <OwnerMarginsSummary
        label={label}
        totalMarginUsd={totalMarginUsd}
        rowsWithoutPrice={rowsWithoutPrice}
        truncated={truncated}
        shownRows={rows.length}
      />
    </div>
  )
}
