'use client'

import { useState } from 'react'
import { ShareModal } from '@/features/share/components/ShareModal'
import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import { useLive } from '@/features/live/components/live-provider'
import type { Vehicle, VehicleState } from '@/types/database'
import type {
  ResSummary,
  VehicleFollowUpPreview,
} from '@/features/vehiculos/types'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { VehicleImagesModal } from '../VehicleImagesModal'
import { VehicleCard } from './vehicle-card'
import { VehicleQuickDrawer } from './vehicle-quick-drawer'
import { buildExportDataForQuote } from './lib/list-helpers'

export function VehiclesListClient({
  list,
  stateMap,
  resSummary,
  quotesByVehicle,
  vFollowUpsByVehicle,
  creatorsByVehicle,
  advisor,
  exchangeMode = 'both',
}: {
  list: Vehicle[]
  stateMap: Map<string, VehicleState>
  resSummary: Map<string, ResSummary>
  quotesByVehicle: Map<string, QuoteWithLinks[]>
  vFollowUpsByVehicle: Map<string, VehicleFollowUpPreview[]>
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
  const [imagesVehicle, setImagesVehicle] = useState<Vehicle | null>(null)
  const [photoSwipe, setPhotoSwipe] = useState<{
    images: string[]
    index: number
  } | null>(null)

  const selQuotes = selected ? (quotesByVehicle.get(selected.id) ?? []) : []
  const selFollowUps = selected
    ? (vFollowUpsByVehicle.get(selected.id) ?? [])
    : []

  function openShare(
    q: QuoteWithLinks,
    defaultMode: 'cotizacion' | 'fotos' | 'social',
  ) {
    setShareState({ quote: q, defaultMode })
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((v) => {
          const st = v.current_state_id
            ? stateMap.get(v.current_state_id)
            : null
          const res = resSummary.get(v.id)
          const latestQuote = quotesByVehicle.get(v.id)?.[0]
          const creatorName = creatorsByVehicle.get(v.id)

          return (
            <VehicleCard
              key={v.id}
              vehicle={v}
              state={st}
              res={res}
              latestQuote={latestQuote}
              creatorName={creatorName}
              exchangeMode={exchangeMode}
              onOpenDetail={() => setSelected(v)}
              onOpenPhotos={(images) => setPhotoSwipe({ images, index: 0 })}
              onShare={() =>
                latestQuote
                  ? openShare(latestQuote, 'social')
                  : setImagesVehicle(v)
              }
            />
          )
        })}
      </div>

      <VehicleQuickDrawer
        vehicle={selected}
        quotes={selQuotes}
        followUps={selFollowUps}
        creatorName={selected ? creatorsByVehicle.get(selected.id) : undefined}
        exchangeMode={exchangeMode}
        onClose={() => setSelected(null)}
        onShareQuote={(q) => openShare(q, 'fotos')}
        onOpenImages={() => {
          if (selected) {
            setImagesVehicle(selected)
          }
          setSelected(null)
        }}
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
          exportTemplate={QuoteExportCard}
          titleText={shareState.quote.title ?? shareState.quote.vehicle?.name}
          shareTitle={shareState.quote.vehicle?.name ?? ''}
          defaultMode={shareState.defaultMode}
          advisor={advisor}
        />
      )}

      {imagesVehicle && (
        <VehicleImagesModal
          open
          onClose={() => setImagesVehicle(null)}
          vehicle={imagesVehicle}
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
