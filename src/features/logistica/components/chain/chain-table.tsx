'use client'

import Link from 'next/link'
import { FileStack, Ship } from 'lucide-react'
import { DocumentsProgressMeter } from '@/components/ui/documents-progress-meter'
import {
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableHeadRow,
  TableRow,
  TableCell,
} from '@/components/ui/table'
import { VisitedDot, visitedTitleClass } from '@/components/ui/visited'
import { useVisitedSnapshot } from '@/lib/visited-store'
import { AdvanceCell } from './advance-cell'
import { belongsToLinks } from '../../lib/belongs-to'
import { daysBarRatio, daysTone, type ChainGroup } from '../../lib/chain-groups'
import { ChainGroupHeader } from './chain-group-header'

const DAYS_BAR: Record<ReturnType<typeof daysTone>, string> = {
  neutral: 'bg-(--viz-muted)',
  warn: 'bg-(--viz-status-warn)',
  critical: 'bg-(--viz-status-critical)',
}

/**
 * La tabla de La cadena: cinco columnas —`Vehículo · En la fase · Documentos ·
 * Pertenece a · Siguiente`— con encabezados de grupo por fase.
 *
 * **No usa `DataTable`**: ese primitivo mapea filas planas y no puede
 * intercalar una fila de encabezado de grupo. Se arma sobre `Table`/`TableRow`
 * /`TableCell` para que las clases sean literalmente las mismas que las del
 * resto de las tablas de la app.
 *
 * **Las filas no son clickeables**, igual que en el prototipo. Lo que navega
 * es el nombre del vehículo, y va a `/logistica/vehiculo/[id]` — que es donde
 * vive `StateChanger`, o sea la salida para todo lo que no es el camino feliz
 * (retroceder, saltar, cancelar; «En patio» tiene 6 salidas). Un `onClick` en
 * toda la fila competiría con el botón `Avanzar` de la última columna. Lo
 * mismo vale para «Pertenece a»: sus dos enlaces (el grupo de embarque y la
 * declaración) son lo único clicable de esa celda.
 */
export function ChainTable({
  groups,
  avgDaysByPhase,
  canAdvance,
  onAdvance,
}: {
  groups: ChainGroup[]
  avgDaysByPhase: Record<string, number | null>
  canAdvance: boolean
  onAdvance: (
    vehicleId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const visited = useVisitedSnapshot()

  return (
    <TableContainer className="card p-0">
      <Table>
        <thead>
          <TableHeadRow className="bg-(--color-paper-soft)">
            <TableHead className="text-[10.5px] tracking-[0.08em] uppercase">
              Vehículo
            </TableHead>
            <TableHead className="w-32 text-[10.5px] tracking-[0.08em] uppercase">
              En la fase
            </TableHead>
            <TableHead className="w-44 text-[10.5px] tracking-[0.08em] uppercase">
              Documentos
            </TableHead>
            <TableHead className="text-[10.5px] tracking-[0.08em] uppercase">
              Pertenece a
            </TableHead>
            <TableHead className="w-44 text-right text-[10.5px] tracking-[0.08em] uppercase">
              Siguiente
            </TableHead>
          </TableHeadRow>
        </thead>
        {groups.map((group) => (
          <TableBody key={group.key}>
            <ChainGroupHeader group={group} />
            {group.rows.map((row) => {
              const ratio = daysBarRatio(
                row.daysInState,
                group.stateId ? avgDaysByPhase[group.stateId] : null,
              )
              const tone = daysTone(ratio)
              const isVisited = visited.at('vehicle', row.id) != null
              const belongsTo = belongsToLinks({
                shipmentReference: row.shipmentReference,
                declarationId: row.activeDeclarationId,
                declarationNumber: row.activeDeclarationNumber,
              })
              return (
                <TableRow key={row.id}>
                  <TableCell truncate>
                    <Link
                      href={`/logistica/vehiculo/${row.id}`}
                      className={`block truncate text-[13.5px] font-semibold hover:underline ${visitedTitleClass(isVisited)}`}
                    >
                      {isVisited ? <VisitedDot /> : null}
                      {row.name}
                    </Link>
                    <span className="tabular block text-[11.5px] text-(--color-ink-faint)">
                      {row.lot}
                    </span>
                  </TableCell>

                  <TableCell nowrap>
                    <div className="flex items-center gap-2">
                      <span
                        className={`tabular text-[12.5px] ${
                          tone === 'critical'
                            ? 'font-semibold text-(--color-rust-ink)'
                            : 'text-(--color-ink-soft)'
                        }`}
                      >
                        {row.daysInState} d
                      </span>
                      {/* Sin promedio de la fase no se dibuja barra: cero
                          afirmaría que la etapa es instantánea, y lo que pasa
                          es que todavía no se sabe. */}
                      {ratio != null ? (
                        <span className="h-1 flex-1 overflow-hidden rounded-full bg-(--viz-track)">
                          <span
                            className={`block h-full rounded-full ${DAYS_BAR[tone]}`}
                            style={{ width: `${Math.round(ratio * 100)}%` }}
                          />
                        </span>
                      ) : null}
                    </div>
                  </TableCell>

                  <TableCell nowrap>
                    <DocumentsProgressMeter
                      approved={row.docsProgress.approved}
                      expected={row.docsProgress.expected}
                    />
                  </TableCell>

                  <TableCell truncate>
                    {belongsTo.shipment || belongsTo.declaration ? (
                      <div className="space-y-0.5">
                        {belongsTo.shipment ? (
                          <Link
                            href={belongsTo.shipment.href}
                            title={`Embarque ${belongsTo.shipment.label}`}
                            className="flex items-center gap-1.5 text-xs text-(--color-copper-ink) hover:underline"
                          >
                            <Ship size={12} className="shrink-0" aria-hidden />
                            <span className="tabular truncate">
                              {belongsTo.shipment.label}
                            </span>
                          </Link>
                        ) : null}
                        {belongsTo.declaration ? (
                          <Link
                            href={belongsTo.declaration.href}
                            title={`Declaración ${belongsTo.declaration.label}`}
                            className="flex items-center gap-1.5 text-xs text-(--color-copper-ink) hover:underline"
                          >
                            <FileStack
                              size={12}
                              className="shrink-0"
                              aria-hidden
                            />
                            <span className="tabular truncate">
                              {belongsTo.declaration.label}
                            </span>
                          </Link>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-(--color-ink-faint)">—</span>
                    )}
                  </TableCell>

                  <TableCell className="text-right">
                    <AdvanceCell
                      vehicleId={row.id}
                      nextState={row.nextState ?? null}
                      blockedReason={row.nextBlockedReason ?? null}
                      canAdvance={canAdvance}
                      onAdvance={onAdvance}
                    />
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        ))}
      </Table>
    </TableContainer>
  )
}
