'use client'

import { useState } from 'react'
import { Images } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtUsd, fmtBob } from '@/lib/utils'
import { AuctionTimeValue } from '@/features/vehiculos/components/auction-time-value'
import { VehicleImageGallery } from '@/features/vehiculos/components/vehicle-image-gallery'
import { VehicleImagesModal } from '@/features/vehiculos/components/VehicleImagesModal'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import type { Vehicle, VehicleEstimate } from '@/types/database'

/** Galería + fila de specs (estimado, año, fin de subasta, VIN) del detalle. */
export function VehicleOverviewCard({
  vehicle,
  estimate,
  exchangeMode,
}: {
  vehicle: Vehicle
  estimate: VehicleEstimate | null
  exchangeMode: string
}) {
  const [managingPhotos, setManagingPhotos] = useState(false)
  const vehicleImages = vehicleImageUrls(vehicle)

  return (
    <Card className="overflow-hidden">
      <div className="relative">
        <VehicleImageGallery
          images={vehicleImages}
          alt={vehicle.name}
          containerClassName="aspect-[16/9] w-full"
        />
        <button
          type="button"
          onClick={() => setManagingPhotos(true)}
          className="btn btn-copper btn-sm absolute right-3 top-3 shadow"
        >
          <Images size={13} /> Cambiar fotos
        </button>
      </div>
      <div className="grid grid-cols-2 gap-px bg-(--color-line) sm:grid-cols-4">
        {estimate ? (
          <div className="bg-(--color-surface-1) p-3">
            <p className="mb-1 text-[0.65rem] font-medium uppercase tracking-wider text-(--color-ink-faint)">
              Estimado
            </p>
            {(exchangeMode === 'both' ||
              exchangeMode === 'blue' ||
              exchangeMode === 'unified') && (
              <p className="tabular text-sm font-semibold text-(--color-copper)">
                {fmtUsd(estimate.total_usd_blue)}
              </p>
            )}
            {(exchangeMode === 'both' || exchangeMode === 'official') && (
              <p className="tabular text-xs text-(--color-ink-faint)">
                {fmtBob(estimate.total_bob)}
              </p>
            )}
          </div>
        ) : (
          <Spec label="Estimado" value="—" />
        )}
        <Spec label="Año" value={vehicle.year ?? '—'} />
        <Spec
          label="Fin subasta"
          value={
            <AuctionTimeValue
              iso={vehicle.auction_end_at}
              yardTz={vehicle.yard_time_zone}
            />
          }
        />
        <Spec label="VIN" value={vehicle.vin ?? '—'} />
      </div>

      <VehicleImagesModal
        open={managingPhotos}
        onClose={() => setManagingPhotos(false)}
        vehicle={vehicle}
      />
    </Card>
  )
}

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-(--color-surface) px-4 py-3">
      <p className="text-xs text-(--color-ink-faint)">{label}</p>
      <p className="tabular mt-0.5 text-sm font-medium">{value}</p>
    </div>
  )
}
