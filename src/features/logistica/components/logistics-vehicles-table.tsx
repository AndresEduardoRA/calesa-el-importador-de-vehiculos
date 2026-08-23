'use client'

import { FileStack, FileWarning, Ship, UserRound } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { DataTable, type Column } from '@/components/ui/table'
import {
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import { useVisitedSnapshot } from '@/lib/visited-store'
import type { VehicleState } from '@/types/database'
import type { LogisticsVehicleRow } from '../queries/logistics-vehicles-list'
import { DocumentsProgressMeter } from '@/components/ui/documents-progress-meter'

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
 * Lista paginada de `/logistica`: la vista por defecto. Presentacional pura
 * — `onOpen` lo decide el caller (`LogisticsListClient`), que es quien
 * mantiene la selección y monta el drawer, mismo reparto de responsabilidad
 * que `ShipmentsListClient`/`ShipmentCard`.
 */
export function LogisticsVehiclesTable({
  items,
  phases,
  onOpen,
}: {
  items: LogisticsVehicleRow[]
  phases: VehicleState[]
  onOpen: (row: LogisticsVehicleRow) => void
}) {
  const phaseById = new Map(phases.map((p) => [p.id, p]))

  // Mismo `kind` que el inventario: un vehículo abierto en /vehiculos ya sale
  // marcado acá. La tabla es densa, así que sin chip — solo punto, color y fila.
  const visited = useVisitedSnapshot()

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
      cell: (row) => {
        const isVisited = visited.at('vehicle', row.id) != null
        return (
          <span
            className={`flex min-w-0 items-center gap-1.5 ${visitedTitleClass(isVisited)}`}
          >
            {isVisited && <VisitedDot />}
            <span className="truncate">{row.name}</span>
          </span>
        )
      },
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
      key: 'progreso',
      header: 'Documentación',
      cell: (row) => (
        <DocumentsProgressMeter
          approved={row.docsProgress.approved}
          expected={row.docsProgress.expected}
        />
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
      onRowClick={onOpen}
      rowClassName={(row) =>
        visitedCardClass(visited.at('vehicle', row.id) != null)
      }
    />
  )
}
