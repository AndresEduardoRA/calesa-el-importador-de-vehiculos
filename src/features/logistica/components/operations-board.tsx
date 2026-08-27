'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ChevronDown,
  FileWarning,
  Loader2,
  Lock,
  UserRound,
} from 'lucide-react'
import { usePrompt } from '@/components/ui/use-confirm'
import {
  VisitedBadgeSlot,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import { useUrlState } from '@/hooks/use-url-state'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import type { VehicleState } from '@/types/database'
import type { ActionResult, BoardVehicle } from '../types'
import {
  BOARD_COLUMN_MAX,
  BOARD_COLUMN_PAGE_SIZE,
  mergeColumnCards,
  pruneLoadedPages,
} from '../lib/board-pagination'
import { buildLogisticsQueryString } from '../lib/logistics-filters'
import { fetchBoardColumnPage } from '../queries/board-column.client'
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
 * **Paginación por columna.** El servidor trae la página 0 de cada fase
 * (`BOARD_COLUMN_PAGE_SIZE`) y el resto lo pide esta pantalla, de a una
 * columna por vez, con "Cargar más" (`fetchBoardColumnPage` →
 * `/api/logistica/board-column`). Cargar más en una columna no toca a las
 * otras: no hay `router.refresh()` en ese camino, y el estado —páginas
 * cargadas, carga en curso, error— está keyeado por `stateId`. El tope es
 * `BOARD_COLUMN_MAX`; al llegar, el botón desaparece y queda el link "Ver
 * todos" a la lista paginada, que no tiene techo.
 *
 * **El conteo nunca miente.** `totalByState` es el `count: 'exact'` real de
 * la fase con los filtros activos, agregado en BD. Cuando supera lo
 * renderizado, la cabecera dice "25 de 312" —no "312"— y el pie de la columna
 * dice si lo que falta está detrás de "Cargar más" o del tope del tablero.
 * Un conteo truncado en silencio es exactamente el bug que rompió esta
 * pantalla antes (ver `20260816120000_logistics_vehicles_view.sql`).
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
  const searchParams = useSearchParams()
  // Qué vehículo está abierto vive en la URL (`?v=`), igual que en la lista:
  // el enlace es compartible y sobrevive a un refresh. Se guarda el id y la
  // tarjeta se resuelve contra las páginas cargadas de su columna — un deep
  // link a un vehículo que ya no está en ellas se limpia solo, mismo criterio
  // que `VehiclesListClient`.
  const [selectedId, setSelectedId] = useUrlState('v', { history: 'push' })
  // Espejo optimista de las props del servidor — ver el comentario análogo en
  // OpportunitiesBoard: dos refresh consecutivos pueden coalescerse, así que
  // el estado local es la fuente de verdad visual entre el drop y el refresh.
  const [byState, setByState] = useState(vehiclesByState)
  const [totals, setTotals] = useState(totalByState)
  // Páginas 1..N que el usuario cargó, por columna. Separadas del espejo de
  // la página 0 para que un refresh del servidor pueda resincronizar esa
  // primera página sin tirar lo que el usuario venía cargando.
  const [loadedByState, setLoadedByState] = useState<
    Record<string, BoardVehicle[]>
  >({})
  const [loadedBlocked, setLoadedBlocked] = useState<
    Record<string, Record<string, string>>
  >({})
  const [pageByState, setPageByState] = useState<Record<string, number>>({})
  const [loadingByState, setLoadingByState] = useState<Record<string, boolean>>(
    {},
  )
  const [errorByState, setErrorByState] = useState<Record<string, string>>({})

  const [prevProps, setPrevProps] = useState(vehiclesByState)
  if (prevProps !== vehiclesByState) {
    setPrevProps(vehiclesByState)
    setByState(vehiclesByState)
    setTotals(totalByState)
    setLoadedByState((prev) => pruneLoadedPages(prev, vehiclesByState))
  }
  // Otro filtro es otro universo: las páginas cargadas con el filtro anterior
  // no describen a este. `verMasBaseHref` ya codifica el filtro activo, así
  // que sirve de firma sin tener que compararlo campo por campo.
  const [prevFilter, setPrevFilter] = useState(verMasBaseHref)
  if (prevFilter !== verMasBaseHref) {
    setPrevFilter(verMasBaseHref)
    setLoadedByState({})
    setLoadedBlocked({})
    setPageByState({})
    setErrorByState({})
  }

  const [draggingVehicle, setDraggingVehicle] = useState<BoardVehicle | null>(
    null,
  )
  const [busy, setBusy] = useState<string | null>(null)
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('vehicle')
  const [error, setError] = useState<string | null>(null)
  const { promptText, dialog } = usePrompt()

  // Lo que se ve en cada columna: página 0 + páginas cargadas, sin duplicados.
  const cardsByState: Record<string, BoardVehicle[]> = {}
  for (const state of states) {
    cardsByState[state.id] = mergeColumnCards(
      byState[state.id],
      loadedByState[state.id],
    )
  }

  // Se resuelve contra el espejo optimista, no contra las props: tras arrastrar
  // una tarjeta con el drawer abierto, la fila sigue encontrándose en su columna
  // nueva sin esperar al refresh. Y una tarjeta de la página 3 se encuentra
  // igual que una de la 0 — el drawer no distingue de dónde salió.
  const selectedVehicle = selectedId
    ? (Object.values(cardsByState)
        .flat()
        .find((v) => v.id === selectedId) ?? null)
    : null

  // El id queda huérfano al cambiar de filtro.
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
    for (const [stateId, list] of Object.entries(cardsByState)) {
      if (list.some((v) => v.id === vehicleId)) {
        return stateId
      }
    }
    return null
  }

  /** Motivo por el que `vehicle` no puede soltarse en `toStateId`, o null si
   *  el movimiento es válido. Combina la transición configurada (grafo de
   *  `vehicle_state_transitions`) con los requisitos documentales
   *  bloqueantes ya resueltos en el servidor — los de la página 0 llegan por
   *  props, los de las páginas cargadas vienen con su propia respuesta, y se
   *  calculan con el mismo `computeTransitionBlock`. */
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
    const reasons =
      blockedReasons[vehicle.id] ?? loadedBlocked[vehicle.id] ?? null
    return reasons?.[toStateId] ?? null
  }

  /** Siguiente página de UNA columna. No refresca el resto del tablero ni
   *  toca el estado de las otras columnas. */
  async function loadMore(stateId: string) {
    const nextPage = (pageByState[stateId] ?? 0) + 1
    setLoadingByState((prev) => ({ ...prev, [stateId]: true }))
    setErrorByState((prev) => {
      const { [stateId]: _dropped, ...rest } = prev
      return rest
    })
    try {
      const result = await fetchBoardColumnPage({
        stateId,
        page: nextPage,
        filterQuery: buildLogisticsQueryString(
          Object.fromEntries(searchParams),
          { v: null },
        ),
      })
      setLoadedByState((prev) => ({
        ...prev,
        [stateId]: [...(prev[stateId] ?? []), ...result.vehicles],
      }))
      setLoadedBlocked((prev) => ({ ...prev, ...result.blockedReasons }))
      setPageByState((prev) => ({ ...prev, [stateId]: nextPage }))
      // El total viene fresco de BD en cada página: si la fase creció o se
      // encogió mientras tanto, la cabecera lo dice.
      setTotals((prev) => ({ ...prev, [stateId]: result.total }))
    } catch (e) {
      setErrorByState((prev) => ({
        ...prev,
        [stateId]:
          e instanceof Error ? e.message : 'No se pudo cargar más vehículos.',
      }))
    } finally {
      setLoadingByState((prev) => ({ ...prev, [stateId]: false }))
    }
  }

  async function moveTo(
    vehicleId: string,
    fromStateId: string,
    toStateId: string,
  ) {
    setBusy(vehicleId)
    setError(null)
    const note = await promptText('Nota para el cambio de estado (opcional):')
    const vehicle = cardsByState[fromStateId]?.find((v) => v.id === vehicleId)
    if (!vehicle) {
      setBusy(null)
      return
    }
    const movedCard = { ...vehicle, currentStateId: toStateId, daysInState: 0 }
    // La tarjeta puede venir de la página 0 o de una cargada después: se la
    // saca de las dos y siempre entra al espejo de la página 0 del destino.
    const prevLoaded = loadedByState
    setByState((prev) => ({
      ...prev,
      [fromStateId]: (prev[fromStateId] ?? []).filter(
        (v) => v.id !== vehicleId,
      ),
      [toStateId]: [...(prev[toStateId] ?? []), movedCard],
    }))
    setLoadedByState((prev) => ({
      ...prev,
      [fromStateId]: (prev[fromStateId] ?? []).filter(
        (v) => v.id !== vehicleId,
      ),
    }))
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
      setLoadedByState(prevLoaded)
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
          const cards = cardsByState[state.id] ?? []
          const total = Math.max(totals[state.id] ?? cards.length, cards.length)
          const hasMore = total > cards.length
          const atCeiling = cards.length >= BOARD_COLUMN_MAX
          const canLoadMore = hasMore && !atCeiling
          const nextChunk = Math.min(
            BOARD_COLUMN_PAGE_SIZE,
            total - cards.length,
            BOARD_COLUMN_MAX - cards.length,
          )
          const isLoading = loadingByState[state.id] === true
          const columnError = errorByState[state.id]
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
                {/* "N de M" mientras falte algo por ver. Mostrar solo el
                    total con menos tarjetas renderizadas es el conteo
                    truncado en silencio que hay que evitar. */}
                <span
                  title={
                    hasMore
                      ? `${cards.length} de ${total} en esta fase`
                      : undefined
                  }
                  className="rounded-full bg-(--color-surface) px-1.5 py-0.5 text-[11px] font-medium text-(--color-ink-faint)"
                >
                  {hasMore ? `${cards.length} de ${total}` : total}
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
                        <div className="mt-1">
                          <VisitedBadgeSlot
                            at={visitedAt}
                            last={
                              visitedAt != null && visitedAt === lastVisitedAt
                            }
                          />
                        </div>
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

                {columnError && (
                  <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-2 py-1.5 text-xs text-(--color-rust)">
                    {columnError}
                  </p>
                )}

                {canLoadMore && (
                  <button
                    type="button"
                    onClick={() => loadMore(state.id)}
                    disabled={isLoading}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-(--color-line) px-2 py-2 text-xs font-medium text-(--color-copper) transition-colors hover:border-(--color-copper) disabled:opacity-60"
                  >
                    {isLoading ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <ChevronDown size={12} />
                    )}
                    {isLoading
                      ? 'Cargando…'
                      : `Cargar ${nextChunk} más${columnError ? ' (reintentar)' : ''}`}
                  </button>
                )}

                {/* Tocar el techo se dice, no se esconde: el botón desaparece
                    pero el usuario ve cuántos quedan y por dónde alcanzarlos. */}
                {atCeiling && hasMore && (
                  <p className="px-1 py-1 text-center text-[11px] leading-snug text-(--color-ink-faint)">
                    Tope del tablero: {cards.length} de {total}.{' '}
                    <Link
                      href={`${verMasBaseHref}&fase=${state.id}`}
                      className="font-medium text-(--color-copper) hover:underline"
                    >
                      Ver todos en la lista
                    </Link>
                  </p>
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
