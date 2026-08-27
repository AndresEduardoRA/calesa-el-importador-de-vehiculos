'use client'

import { useEffect } from 'react'
import { useLive } from '@/features/live/components/live-provider'
import { useUrlState } from '@/hooks/use-url-state'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { SoldVehicleInfo } from '@/features/cotizaciones/queries/sold-vehicles'
import { QuoteCard } from './quote-card'
import { QuoteQuickDrawer } from './quote-quick-drawer'

/**
 * Listado de cotizaciones: cards clicables + un único drawer de detalle fuera
 * del map (mismo patrón que `LeadsListClient` y `VehiclesListClient`).
 *
 * Qué cotización está abierta vive en la URL (`?quote=`), así que volver desde
 * el menú —o recargar, o compartir el enlace— reabre el mismo detalle. Si el id
 * ya no está en la página actual (cambió el filtro, se eliminó la cotización)
 * el param se limpia solo: no se hace una segunda consulta para rescatarlo.
 */
export function QuotesListClient({
  quotes,
  quoteCountByVehicle,
  soldByVehicle,
  soldByOfficeVehicle,
  currentUserId,
  currentUserRole,
  exchangeMode,
  showBob,
  favIds,
  advisor,
}: {
  quotes: QuoteDetail[]
  /** Cotizaciones totales por vehículo (el listado colapsa a la más reciente). */
  quoteCountByVehicle?: Map<string, number> | undefined
  /**
   * Vehículos de esta página que ya se vendieron, con la cotización que cerró
   * la venta. Sólo alimenta un aviso: las preventas hermanas no se modifican.
   */
  soldByVehicle?: Map<string, SoldVehicleInfo> | undefined
  soldByOfficeVehicle?: Map<string, SoldVehicleInfo> | undefined
  currentUserId: string
  currentUserRole: string
  /** Default de la app — solo aplica a cotizaciones sin `exchange_mode` propio. */
  exchangeMode: ExchangeMode
  showBob: boolean
  favIds: string[]
  advisor: { name: string | null; phone: string | null }
}) {
  const [selectedId, setSelectedId] = useUrlState('quote', { history: 'push' })
  const live = useLive()

  const favSet = new Set(favIds)
  const isAdminOrOwner =
    currentUserRole === 'owner' || currentUserRole === 'admin'

  /** La venta que cerró este vehículo, si no fue esta misma cotización. */
  const soldInfoFor = (qt: QuoteDetail): SoldVehicleInfo | null => {
    const info =
      (qt.vehicle?.id ? soldByVehicle?.get(qt.vehicle.id) : undefined) ??
      (qt.office_vehicle_id
        ? soldByOfficeVehicle?.get(qt.office_vehicle_id)
        : undefined)
    // Si la venta ES esta cotización no hay nada que avisar.
    return info && info.quoteId !== qt.id ? info : null
  }

  const selected = selectedId
    ? (quotes.find((qt) => qt.id === selectedId) ?? null)
    : null

  useEffect(() => {
    if (selectedId && !selected) {
      setSelectedId(null)
    }
  }, [selectedId, selected, setSelectedId])

  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('quote')

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-4">
        {quotes.map((qt) => {
          const visitedAt = visited.at('quote', qt.id)
          return (
            <QuoteCard
              key={qt.id}
              quote={qt}
              status={qt.status}
              favCount={qt.favorites_count ?? 0}
              isFav={favSet.has(qt.id)}
              isAdminOrOwner={isAdminOrOwner}
              exchangeMode={qt.exchange_mode ?? exchangeMode}
              live={live}
              siblingCount={
                qt.vehicle?.id
                  ? quoteCountByVehicle?.get(qt.vehicle.id)
                  : undefined
              }
              soldElsewhere={soldInfoFor(qt)}
              visitedAt={visitedAt}
              isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
              onOpen={() => {
                markVisited('quote', qt.id)
                setSelectedId(qt.id)
              }}
            />
          )
        })}
      </div>

      <QuoteQuickDrawer
        quote={selected}
        onClose={() => setSelectedId(null)}
        tabParam="qtab"
        historyParam="qhist"
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        exchangeMode={exchangeMode}
        showBob={showBob}
        advisor={advisor}
        initialIsFav={selected ? favSet.has(selected.id) : false}
        soldElsewhere={selected ? soldInfoFor(selected) : null}
      />
    </>
  )
}
