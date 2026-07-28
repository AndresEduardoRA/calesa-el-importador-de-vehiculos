'use client'

import { useState } from 'react'
import { ShareModal } from '@/features/share/components/ShareModal'
import { resolveExportTemplate } from '@/features/cotizaciones/components/quote-export-template'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import { useLive } from '@/features/live/components/live-provider'
import type { Vehicle, VehicleState } from '@/types/database'
import type { ResSummary } from '@/features/vehiculos/types'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { VehicleCard } from './vehicle-card'
import { VehicleQuickDrawer } from './vehicle-quick-drawer'
import { buildExportDataForQuote } from './lib/list-helpers'

export function VehiclesListClient({
  list,
  stateMap,
  resSummary,
  quotesByVehicle,
  creatorsByVehicle,
  advisor,
  exchangeMode = 'both',
}: {
  list: Vehicle[]
  stateMap: Map<string, VehicleState>
  resSummary: Map<string, ResSummary>
  quotesByVehicle: Map<string, QuoteWithLinks[]>
  creatorsByVehicle: Map<string, string>
  advisor?: { name: string | null; phone: string | null } | undefined
  exchangeMode?: ExchangeMode | undefined
}) {
  const live = useLive()
  const [selected, setSelected] = useState<Vehicle | null>(null)
  const [shareState, setShareState] = useState<{
    quote: QuoteWithLinks
    defaultMode: 'cotizacion' | 'fotos' | 'social'
  } | null>(null)
  const [photoSwipe, setPhotoSwipe] = useState<{
    images: string[]
    index: number
  } | null>(null)

  function openShare(
    q: QuoteWithLinks,
    defaultMode: 'cotizacion' | 'fotos' | 'social',
  ) {
    setShareState({ quote: q, defaultMode })
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.map((v) => {
          const st = v.current_state_id
            ? stateMap.get(v.current_state_id)
            : null
          const res = resSummary.get(v.id)
          const latestQuote = quotesByVehicle.get(v.id)?.[0]

          return (
            <VehicleCard
              key={v.id}
              vehicle={v}
              state={st}
              res={res}
              latestQuote={latestQuote}
              exchangeMode={exchangeMode}
              onOpenDetail={() => setSelected(v)}
              onOpenPhotos={(images) => setPhotoSwipe({ images, index: 0 })}
            />
          )
        })}
      </div>

      <VehicleQuickDrawer
        vehicle={selected}
        creatorName={selected ? creatorsByVehicle.get(selected.id) : undefined}
        exchangeMode={exchangeMode}
        onClose={() => setSelected(null)}
        onShareQuote={(q) => openShare(q, 'fotos')}
        onOpenPhotos={(images) => setPhotoSwipe({ images, index: 0 })}
      />

      {shareState && (
        <ShareModal
          open
          onClose={() => setShareState(null)}
          quote={shareState.quote}
          exportData={{
            ...buildExportDataForQuote(shareState.quote, exchangeMode),
            hideCurrency: live,
          }}
          exportTemplate={resolveExportTemplate(shareState.quote.import_source)}
          titleText={shareState.quote.title ?? shareState.quote.vehicle?.name}
          shareTitle={shareState.quote.vehicle?.name ?? ''}
          defaultMode={shareState.defaultMode}
          advisor={advisor}
        />
      )}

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
