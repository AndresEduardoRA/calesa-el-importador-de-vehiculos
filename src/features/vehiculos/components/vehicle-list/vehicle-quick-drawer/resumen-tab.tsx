'use client'

import { Pencil, User } from 'lucide-react'
import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import type { Vehicle } from '@/types/database'
import { AuctionTimeValue } from '@/features/vehiculos/components/auction-time-value'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import { VehicleSpecsAccordions } from '@/features/vehiculos/components/vehicle-detail-sections'

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-(--color-surface) px-3 py-2.5">
      <p className="text-xs text-(--color-ink-faint)">{label}</p>
      <p className="tabular mt-0.5 text-sm font-medium">{value}</p>
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === '') {
    return null
  }
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  )
}

export function ResumenTab({
  vehicle,
  creatorName,
  onEdit,
  onOpenPhotos,
}: {
  vehicle: Vehicle
  creatorName: string | undefined
  onEdit: () => void
  onOpenPhotos: (images: string[]) => void
}) {
  const images = vehicleImageUrls(vehicle)

  return (
    <div className="space-y-4">
      <div
        className={`aspect-video overflow-hidden rounded-lg bg-(--color-surface-2)${images.length > 0 ? ' cursor-zoom-in' : ''}`}
        onClick={() => images.length > 0 && onOpenPhotos(images)}
      >
        {images[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={images[0]}
            alt={vehicle.name}
            className="h-full w-full object-cover"
          />
        )}
      </div>

      <button
        type="button"
        onClick={onEdit}
        className="btn btn-primary btn-sm w-full justify-center gap-1.5"
      >
        <Pencil size={13} /> Editar vehículo
      </button>

      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-(--color-line)">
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

      <VehicleSpecsAccordions vehicle={vehicle} />

      <AccordionSection title="Metadatos">
        <div className="divide-y divide-(--color-line)">
          <Row
            label="Creado por"
            value={
              creatorName ? (
                <span className="flex items-center justify-end gap-1">
                  <User size={11} /> {creatorName}
                </span>
              ) : null
            }
          />
          <Row
            label="Fecha de subasta"
            value={vehicle.auction_date ? fmtDate(vehicle.auction_date) : null}
          />
          <Row label="Creado el" value={fmtDateTime(vehicle.created_at)} />
          <Row label="Actualizado el" value={fmtDateTime(vehicle.updated_at)} />
        </div>
      </AccordionSection>
    </div>
  )
}
