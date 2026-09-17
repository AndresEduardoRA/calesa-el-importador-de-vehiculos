'use client'

import { useEffect, useState } from 'react'
import { useUrlState } from '@/hooks/use-url-state'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle, VehicleState } from '@/types/database'
import type { ResSummary } from '@/features/vehiculos/types'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { usaWebVisibility } from '@/features/vehiculos/lib/web-visibility'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import { VehicleCard } from './vehicle-card'
import { VehicleQuickDrawer } from './vehicle-quick-drawer'

export function VehiclesListClient({
  list,
  stateMap,
  resSummary,
  quotesByVehicle,
  creatorsByVehicle,
  advisor,
  exchangeMode = 'both',
  currentUserId,
  currentUserRole,
  quoteReady,
  showUsa,
}: {
  list: Vehicle[]
  stateMap: Map<string, VehicleState>
  resSummary: Map<string, ResSummary>
  quotesByVehicle: Map<string, QuoteWithLinks[]>
  creatorsByVehicle: Map<string, string>
  advisor?: { name: string | null; phone: string | null } | undefined
  exchangeMode?: ExchangeMode | undefined
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  quoteReady?: boolean | undefined
  /**
   * `web_settings.show_usa`. `undefined` = la pantalla no lo resolvió (el
   * cotizador monta esta lista sin él), y entonces no se pinta ningún badge de
   * vitrina: mejor no decir nada que decir algo que no se verificó.
   */
  showUsa?: boolean | undefined
}) {
  // Qué vehículo está abierto vive en la URL (`?vehiculo=`): volver desde el
  // menú, recargar o compartir el enlace reabre el mismo detalle.
  const [selectedId, setSelectedId] = useUrlState('vehiculo', {
    history: 'push',
  })
  const [photoSwipe, setPhotoSwipe] = useState<{
    images: string[]
    index: number
  } | null>(null)

  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('vehicle')
  const selected = selectedId
    ? (list.find((v) => v.id === selectedId) ?? null)
    : null

  // El id puede quedar huérfano al cambiar de filtro o de página.
  useEffect(() => {
    if (selectedId && !selected) {
      setSelectedId(null)
    }
  }, [selectedId, selected, setSelectedId])

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6">
        {list.map((v) => {
          const st = v.current_state_id
            ? stateMap.get(v.current_state_id)
            : null

          const res = resSummary.get(v.id)

          // `quotesByVehicle` viene ordenado ascendente: la card muestra la
          // primera cotización que se le hizo al vehículo.
          const firstQuote = quotesByVehicle.get(v.id)?.[0]
          const visitedAt = visited.at('vehicle', v.id)

          // La visibilidad se arma con la fase YA resuelta del `stateMap`: es
          // el mismo `JOIN vehicle_states` que hace `web.vehiculos_usa`, sin
          // una lectura extra.
          const webVisibility =
            showUsa === undefined
              ? undefined
              : usaWebVisibility({
                  isPublic: v.is_public,
                  deletedAt: v.deleted_at,
                  state: st
                    ? {
                        name: st.name,
                        isPublicListing: st.is_public_listing,
                        isActive: st.is_active,
                      }
                    : null,
                  publicPriceUsd: v.public_price_usd,
                  imageCount: vehicleImageUrls(v).length,
                  showcaseOn: showUsa,
                })

          return (
            <VehicleCard
              key={v.id}
              vehicle={v}
              state={st}
              res={res}
              firstQuote={firstQuote}
              exchangeMode={exchangeMode}
              visitedAt={visitedAt}
              isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
              {...(webVisibility ? { webVisibility } : {})}
              onOpenDetail={() => {
                markVisited('vehicle', v.id)
                setSelectedId(v.id)
              }}
            />
          )
        })}
      </div>

      <VehicleQuickDrawer
        vehicle={selected}
        creatorName={selected ? creatorsByVehicle.get(selected.id) : undefined}
        exchangeMode={exchangeMode}
        onClose={() => setSelectedId(null)}
        tabParam="vtab"
        quoteParam="vcot"
        onOpenPhotos={(images) => setPhotoSwipe({ images, index: 0 })}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        advisor={advisor}
        quoteReady={quoteReady}
      />

      {photoSwipe && (
        <PhotoSwipeViewer
          images={photoSwipe.images}
          index={photoSwipe.index}
          onClose={() => setPhotoSwipe(null)}
        />
      )}
    </>
  )
}
