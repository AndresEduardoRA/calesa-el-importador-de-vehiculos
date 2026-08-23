'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FileWarning, Loader2, Lock, UserRound } from 'lucide-react'
import { usePrompt } from '@/components/ui/use-confirm'
import {
  VisitedBadge,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import { useUrlState } from '@/hooks/use-url-state'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import type { VehicleState } from '@/types/database'
import type { ActionResult, BoardVehicle } from '../types'
import type { LogisticsDrawerContext } from '../queries/logistics-drawer-context'
import { LogisticsVehicleDrawer } from './vehicle-drawer'

/** Días en el estado a partir de los cuales una tarjeta se marca "trabada". */
const STUCK_THRESHOLD_DAYS = 7

/**
 * Tablero de operaciones por fase: kanban de vehículos agrupados por estado
 * logístico. Mismo patrón que `OpportunitiesBoard`
 * (`oportunidades/components/opportunities-board.tsx`): drag & drop nativo
 * HTML5 sin librería, espejo optimista que revierte si la action falla.
 *
 * Diferencia clave: acá arrastrar dispara `change_vehicle_state()`, que
 * además de mover la tarjeta valida documentos obligatorios — más caro que
 * mover una oportunidad. Por eso, mientras se arrastra una tarjeta, las
 * columnas a las que NO se puede soltar se atenúan y muestran el motivo en
 * `title` (mismo criterio `disabledReason`/`blockedReasons` de
 * `StateChanger`) en vez de dejar que el usuario lo descubra recién al
 * soltar — el rechazo del servidor sigue siendo la fuente de verdad si de
 * todos modos se intenta.
 *
 * **Cada columna trae como mucho `BOARD_COLUMN_PAGE_SIZE` tarjetas**
 * (`operations-board.ts`), ordenadas por más antiguo primero — lo que sirve
 * al propósito del tablero, ver qué está trabado. `totalByState` es el
 * conteo real por fase (con los filtros activos); cuando supera lo
 * renderizado, la cabecera de la columna —que no scrollea, a diferencia del
 * cuerpo— muestra un link "Ver todos" a la lista paginada filtrada por esa
 * fase, así que sigue siendo alcanzable sin buscarlo. Un vehículo recién
 * soltado en una columna que ya tiene el tope puede no reaparecer tras el
 * refresh si quedó fuera del corte por antigüedad: sigue existiendo, visible
 * desde "Ver todos".
 *
 * **Clic en una tarjeta abre el drawer de logística** (resumen de fase,
 * custodia, documentos, próximas fases y costos — ver
 * `vehicle-drawer/`), no navega a `/vehiculos/{id}`: el tablero es superficie
 * de quien opera logística, y la ficha comercial es otro oficio. El único
 * camino que sigue llevando ahí es el footer del drawer, "Abrir detalle
 * logístico", y ese lleva a `/logistica/vehiculo/{id}` (no a la ficha
 * comercial), solo bajo perspectiva admin/owner.
 */
export function OperationsBoard({
  states,
  transitions,
  vehiclesByState,
  totalByState,
  blockedReasons,
  canDrag,
  onChangeState,
  /** Query string base (filtro activo, sin `page` ni `fase`) para el link
   *  "Ver todos" de cada columna. Siempre arranca con `?` (al menos trae
   *  `vista=lista`). */
  verMasBaseHref,
  context,
}: {
  states: VehicleState[]
  transitions: { from_state_id: string; to_state_id: string }[]
  vehiclesByState: Record<string, BoardVehicle[]>
  totalByState: Record<string, number>
  blockedReasons: Record<string, Record<string, string>>
  canDrag: boolean
  onChangeState: (
    vehicleId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<ActionResult>
  verMasBaseHref: string
  /** Sesión y permisos del drawer — resueltos server-side por la página. */
  context: LogisticsDrawerContext
}) {
  const router = useRouter()
  // Qué vehículo está abierto vive en la URL (`?v=`), igual que en la lista:
  // el enlace es compartible y sobrevive a un refresh. Se guarda el id y la
  // tarjeta se resuelve contra la página cargada de su columna — un deep link
  // a un vehículo que ya no está en ella se limpia solo, mismo criterio que
  // `VehiclesListClient`.
  const [selectedId, setSelectedId] = useUrlState('v', { history: 'push' })
  // Espejo optimista de las props del servidor — ver el comentario análogo en
  // OpportunitiesBoard: dos refresh consecutivos pueden coalescerse, así que
  // el estado local es la fuente de verdad visual entre el drop y el refresh.
  const [byState, setByState] = useState(vehiclesByState)
  const [totals, setTotals] = useState(totalByState)
  const [prevProps, setPrevProps] = useState(vehiclesByState)
  if (prevProps !== vehiclesByState) {
    setPrevProps(vehiclesByState)
    setByState(vehiclesByState)
    setTotals(totalByState)
  }
  const [draggingVehicle, setDraggingVehicle] = useState<BoardVehicle | null>(
    null,
  )
  const [busy, setBusy] = useState<string | null>(null)
  const visited = useVisitedSnapshot()
  const [error, setError] = useState<string | null>(null)
  const { promptText, dialog } = usePrompt()

  // Se resuelve contra el espejo optimista, no contra las props: tras arrastrar
  // una tarjeta con el drawer abierto, la fila sigue encontrándose en su columna
  // nueva sin esperar al refresh.
  const selectedVehicle = selectedId
    ? (Object.values(byState)
        .flat()
        .find((v) => v.id === selectedId) ?? null)
    : null

  // El id queda huérfano al cambiar de filtro o al paginar una columna.
  useEffect(() => {
    if (selectedId && !selectedVehicle) {
      setSelectedId(null)
    }
  }, [selectedId, selectedVehicle, setSelectedId])

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitions) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  function findFromStateId(vehicleId: string): string | null {
    for (const [stateId, list] of Object.entries(byState)) {
      if (list.some((v) => v.id === vehicleId)) {
        return stateId
      }
    }
    return null
  }

  /** Motivo por el que `vehicle` no puede soltarse en `toStateId`, o null si
   *  el movimiento es válido. Combina la transición configurada (grafo de
   *  `vehicle_state_transitions`) con los requisitos documentales
   *  bloqueantes ya resueltos en el servidor (`blockedReasons`). */
  function dropBlockReason(
    vehicle: BoardVehicle,
    toStateId: string,
  ): string | null {
    if (vehicle.currentStateId === toStateId) {
      return null
    }
    if (!transitionsFrom.get(vehicle.currentStateId)?.has(toStateId)) {
      return 'Sin transición configurada entre esos estados.'
    }
    return blockedReasons[vehicle.id]?.[toStateId] ?? null
  }

  async function moveTo(
    vehicleId: string,
    fromStateId: string,
    toStateId: string,
  ) {
    setBusy(vehicleId)
    setError(null)
    const note = await promptText('Nota para el cambio de estado (opcional):')
    setByState((prev) => {
      const vehicle = prev[fromStateId]?.find((v) => v.id === vehicleId)
      if (!vehicle) {
        return prev
      }
      return {
        ...prev,
        [fromStateId]: prev[fromStateId]!.filter((v) => v.id !== vehicleId),
        [toStateId]: [
          ...(prev[toStateId] ?? []),
          { ...vehicle, currentStateId: toStateId, daysInState: 0 },
        ],
      }
    })
    // Mismo espejo optimista que las tarjetas, y mismo revert: sin esto el
    // badge de origen/destino se queda mostrando el total viejo hasta el
    // refresh, aunque la tarjeta ya se vea movida.
    setTotals((prev) => ({
      ...prev,
      [fromStateId]: Math.max(0, (prev[fromStateId] ?? 0) - 1),
      [toStateId]: (prev[toStateId] ?? 0) + 1,
    }))
    const res = await onChangeState(vehicleId, toStateId, note)
    setBusy(null)
    if (res.error) {
      setError(res.error)
      setByState(vehiclesByState) // revertir al valor del servidor
      setTotals(totalByState)
      return
    }
    router.refresh()
  }

  return (
    <div className="space-y-3">
      {dialog}
      {error && (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          {error}
        </p>
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {states.map((state) => {
          const cards = byState[state.id] ?? []
          const total = totals[state.id] ?? cards.length
          const hasMore = total > cards.length
          const isOtherColumn =
            draggingVehicle != null &&
            draggingVehicle.currentStateId !== state.id
          const reason = draggingVehicle
            ? dropBlockReason(draggingVehicle, state.id)
            : null
          const isValidTarget = isOtherColumn && reason == null

          return (
            <div
              key={state.id}
              title={isOtherColumn && reason ? reason : undefined}
              className={`flex w-64 shrink-0 flex-col rounded-xl border bg-(--color-surface-2) transition-opacity ${
                isOtherColumn && !isValidTarget
                  ? 'border-(--color-line) opacity-40 grayscale-[0.5]'
                  : isValidTarget
                    ? 'border-(--color-copper)'
                    : 'border-(--color-line)'
              }`}
              onDragOver={(e) => {
                if (canDrag && isValidTarget) {
                  e.preventDefault()
                }
              }}
              onDrop={async (e) => {
                e.preventDefault()
                const vehicleId = e.dataTransfer.getData('vehicleId')
                setDraggingVehicle(null)
                if (!canDrag || !vehicleId || !isValidTarget) {
                  return
                }
                const fromStateId = findFromStateId(vehicleId)
                if (!fromStateId) {
                  return
                }
                await moveTo(vehicleId, fromStateId, state.id)
              }}
            >
              <div
                className="flex items-center gap-2 rounded-t-xl border-b border-(--color-line) px-3 py-2.5"
                style={{ borderTopColor: state.color, borderTopWidth: 3 }}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: state.color }}
                />
                <span className="flex-1 truncate text-sm font-semibold">
                  {state.name}
                </span>
                {isOtherColumn && !isValidTarget && (
                  <Lock size={12} className="text-(--color-ink-faint)" />
                )}
                <span className="rounded-full bg-(--color-surface) px-1.5 py-0.5 text-[11px] font-medium text-(--color-ink-faint)">
                  {total}
                </span>
              </div>

              {/* "Ver todos" en la cabecera —no en el cuerpo, que scrollea—
                  para que quede visible sin bajar hasta el fondo de la
                  columna cuando `total` supera lo renderizado. */}
              {hasMore && (
                <Link
                  href={`${verMasBaseHref}&fase=${state.id}`}
                  className="border-b border-(--color-line) px-3 py-1.5 text-center text-xs font-medium text-(--color-copper) hover:underline"
                >
                  Ver todos ({total})
                </Link>
              )}

              <div
                className="flex flex-col gap-2 overflow-y-auto p-2"
                style={{ maxHeight: '70vh' }}
              >
                {cards.length === 0 ? (
                  <p className="py-4 text-center text-xs text-(--color-ink-faint)">
                    Vacío
                  </p>
                ) : (
                  cards.map((vehicle) => {
                    const isBusy = busy === vehicle.id
                    const isDragging = draggingVehicle?.id === vehicle.id
                    const stuck = vehicle.daysInState >= STUCK_THRESHOLD_DAYS
                    const visitedAt = visited.at('vehicle', vehicle.id)

                    return (
                      <button
                        key={vehicle.id}
                        type="button"
                        onClick={() => {
                          markVisited('vehicle', vehicle.id)
                          setSelectedId(vehicle.id)
                        }}
                        draggable={canDrag}
                        onDragStart={(e) => {
                          if (!canDrag) {
                            return
                          }
                          e.dataTransfer.setData('vehicleId', vehicle.id)
                          setDraggingVehicle(vehicle)
                        }}
                        onDragEnd={() => setDraggingVehicle(null)}
                        className={`block w-full rounded-lg border p-2.5 text-left transition-opacity hover:border-(--color-copper) ${
                          visitedAt != null
                            ? visitedCardClass(true)
                            : 'border-(--color-line) bg-(--color-surface)'
                        } ${isDragging ? 'opacity-40' : ''}`}
                      >
                        <div className="flex min-w-0 items-center gap-1 text-sm font-medium">
                          {visitedAt != null && <VisitedDot />}
                          <span
                            className={`truncate ${visitedTitleClass(visitedAt != null)}`}
                          >
                            {vehicle.name}
                          </span>
                          {isBusy && (
                            <Loader2
                              size={12}
                              className="ml-auto shrink-0 animate-spin text-(--color-copper)"
                            />
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-xs text-(--color-ink-faint)">
                          Lote {vehicle.lot}
                        </p>
                        {visitedAt != null && (
                          <div className="mt-1">
                            <VisitedBadge at={visitedAt} />
                          </div>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={
                              stuck
                                ? 'font-semibold text-(--color-rust)'
                                : 'text-(--color-ink-soft)'
                            }
                          >
                            {vehicle.daysInState}{' '}
                            {vehicle.daysInState === 1 ? 'día' : 'días'}
                          </span>
                          {vehicle.pendingDocsCount > 0 && (
                            <span className="flex items-center gap-1 text-(--color-copper-dark)">
                              <FileWarning size={11} />
                              {vehicle.pendingDocsCount}
                            </span>
                          )}
                        </div>
                        {vehicle.advisorName && (
                          <p className="mt-1 flex min-w-0 items-center gap-1 truncate text-xs text-(--color-ink-faint)">
                            <UserRound size={11} className="shrink-0" />
                            {vehicle.advisorName}
                          </p>
                        )}
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>

      <LogisticsVehicleDrawer
        vehicle={selectedVehicle}
        onClose={() => setSelectedId(null)}
        context={context}
        paramPrefix="v"
      />
    </div>
  )
}
