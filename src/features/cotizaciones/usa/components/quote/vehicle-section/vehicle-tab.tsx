'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Loader2 } from 'lucide-react'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { VehicleQuickDrawerBody } from '@/features/vehiculos/components/vehicle-list/vehicle-quick-drawer'
import { fetchVehicleFull } from '@/features/cotizaciones/queries/quote-detail.client'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import type {
  ExchangeMode,
  QuotePickerVehicle,
} from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import { VehicleSection } from './index'
import type { VehicleSectionProps } from './types'

/**
 * Tab Vehículo (USA) = lista (VehicleSection) + detalle maestro-detalle. Al tocar
 * una card se trae el vehículo completo y se muestra el detalle: drawer lateral
 * en desktop, in-place en mobile (reutiliza VehicleQuickDrawerBody).
 */
export function VehicleTab({
  exchangeMode,
  ...sectionProps
}: Omit<VehicleSectionProps, 'onOpenDetail'> & {
  exchangeMode: ExchangeMode
}) {
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailVehicle, setDetailVehicle] = useState<Vehicle | null>(null)
  const [photoSwipe, setPhotoSwipe] = useState<{
    images: string[]
    index: number
  } | null>(null)

  async function openDetail(v: QuotePickerVehicle) {
    setDetailOpen(true)
    setDetailVehicle(null)
    const full = await fetchVehicleFull(v.id)
    setDetailVehicle(full)
  }

  function closeDetail() {
    setDetailOpen(false)
    setDetailVehicle(null)
  }

  const detail = detailOpen ? (
    detailVehicle ? (
      <VehicleQuickDrawerBody
        vehicle={detailVehicle}
        creatorName={undefined}
        exchangeMode={exchangeMode}
        onClose={closeDetail}
        onOpenPhotos={(images) => setPhotoSwipe({ images, index: 0 })}
      />
    ) : (
      <div className="flex justify-center py-10">
        <Loader2 size={18} className="animate-spin text-(--color-ink-faint)" />
      </div>
    )
  ) : null

  const detailFooter = detailVehicle ? (
    <Link
      href={`/vehiculos/${detailVehicle.id}`}
      className="btn btn-primary w-full justify-center gap-2"
    >
      <ExternalLink size={13} /> Ver página completa
    </Link>
  ) : undefined

  return (
    <>
      <QuoteMasterDetail
        list={<VehicleSection {...sectionProps} onOpenDetail={openDetail} />}
        detail={detail}
        detailTitle={detailVehicle?.name ?? 'Vehículo'}
        detailFooter={detailFooter}
        onBack={closeDetail}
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
