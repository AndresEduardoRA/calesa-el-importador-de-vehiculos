'use client'

import { useRouter } from 'next/navigation'
import { FileStack, FileWarning, Ship, UserRound } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { DataTable, type Column } from '@/components/ui/table'
import type { VehicleState } from '@/types/database'
import type { LogisticsVehicleRow } from '../queries/logistics-vehicles-list'

const AFORO_LABEL: Record<string, string> = {
  green: 'Verde',
  yellow: 'Amarillo',
  red: 'Rojo',
}

/** Mismos tres colores que `customs-card.tsx` (canal de aforo). */
const AFORO_STYLE: Record<string, React.CSSProperties> = {
  green: { color: 'var(--color-pine)' },
  yellow: { color: 'var(--color-copper-dark)' },
  red: { color: 'var(--color-rust)' },
}

/**
 * Lista paginada de `/logistica`: la vista por defecto. Cada fila lleva a la
 * ficha de vehículo (`/vehiculos/{id}`) — mismo destino que hoy usan las
 * tarjetas del tablero. El drawer con resumen logístico (Fase 4) va a
 * reemplazar esto por una apertura in-page; hasta entonces, el destino actual
 * es la referencia más útil que ya existe.
 */
export function LogisticsVehiclesTable({
  items,
  phases,
}: {
  items: LogisticsVehicleRow[]
  phases: VehicleState[]
}) {
  const router = useRouter()
  const phaseById = new Map(phases.map((p) => [p.id, p]))

  const columns: Column<LogisticsVehicleRow>[] = [
    {
      key: 'lot',
      header: 'Lote',
      cell: (row) => row.lot,
      variant: 'mono',
      nowrap: true,
    },
    {
      key: 'name',
      header: 'Vehículo',
      cell: (row) => row.name,
      truncate: true,
    },
    {
      key: 'fase',
      header: 'Fase',
      cell: (row) => {
        const phase = phaseById.get(row.currentStateId)
        return <StatePill name={phase?.name ?? null} color={phase?.color} />
      },
      nowrap: true,
    },
    {
      key: 'dias',
      header: 'Días en fase',
      cell: (row) =>
        `${row.daysInState} día${row.daysInState === 1 ? '' : 's'}`,
      nowrap: true,
    },
    {
      key: 'docs',
      header: 'Docs.',
      cell: (row) =>
        row.pendingDocsCount > 0 ? (
          <span className="flex items-center gap-1 text-(--color-copper-dark)">
            <FileWarning size={12} /> {row.pendingDocsCount}
          </span>
        ) : (
          <span className="text-(--color-ink-faint)">—</span>
        ),
      nowrap: true,
    },
    {
      key: 'embarque',
      header: 'Embarque',
      cell: (row) =>
        row.activeShipmentId ? (
          <Ship size={14} className="text-(--color-copper)" />
        ) : (
          <span className="text-(--color-ink-faint)">—</span>
        ),
      nowrap: true,
    },
    {
      key: 'aduana',
      header: 'Aforo',
      cell: (row) =>
        row.activeDeclarationAforo ? (
          <span
            className="flex items-center gap-1"
            style={AFORO_STYLE[row.activeDeclarationAforo]}
          >
            <FileStack size={14} />
            {AFORO_LABEL[row.activeDeclarationAforo] ??
              row.activeDeclarationAforo}
          </span>
        ) : (
          <span className="text-(--color-ink-faint)">—</span>
        ),
      nowrap: true,
    },
    {
      key: 'asesor',
      header: 'Asesor',
      cell: (row) =>
        row.advisorName ? (
          <span className="flex min-w-0 items-center gap-1">
            <UserRound
              size={12}
              className="shrink-0 text-(--color-ink-faint)"
            />
            <span className="truncate">{row.advisorName}</span>
          </span>
        ) : (
          <span className="text-(--color-ink-faint)">—</span>
        ),
      truncate: true,
    },
  ]

  return (
    <DataTable
      columns={columns}
      rows={items}
      rowKey={(row) => row.id}
      onRowClick={(row) => router.push(`/vehiculos/${row.id}`)}
    />
  )
}
