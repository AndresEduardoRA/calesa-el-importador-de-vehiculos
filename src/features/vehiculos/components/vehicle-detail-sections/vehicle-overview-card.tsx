import { Card } from '@/components/ui/ui'
import { fmtUsd, fmtBob } from '@/lib/utils'
import { formatAuction } from '@/lib/dates'
import { VehicleImageGallery } from '@/features/vehiculos/components/vehicle-image-gallery'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import type { Vehicle } from '@/types/database'
import type { VehicleEstimate } from '@/features/vehiculos/queries/vehicle-detail'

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
  const vehicleImages = vehicleImageUrls(vehicle)

  return (
    <Card className="overflow-hidden">
      <VehicleImageGallery
        images={vehicleImages}
        alt={vehicle.name}
        containerClassName="aspect-[16/9] w-full"
      />
      <div className="grid grid-cols-2 gap-px bg-(--color-line) sm:grid-cols-3">
        {estimate ? (
          <div className="bg-(--color-surface-1) p-3">
            <p className="mb-1 text-[0.65rem] font-medium uppercase tracking-wider text-(--color-ink-faint)">
              Estimado
            </p>
            {(exchangeMode === 'both' || exchangeMode === 'blue') && (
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
            vehicle.auction_end_at
              ? formatAuction(vehicle.auction_end_at, vehicle.yard_time_zone)
              : '—'
          }
        />
        <Spec label="VIN" value={vehicle.vin ?? '—'} />
      </div>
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
