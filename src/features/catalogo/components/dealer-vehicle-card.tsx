'use client'

import { ImageOff } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { VEHICLE_TYPE_OPTIONS } from '@/features/cotizaciones/lib/vehicle-type'
import { fmtDealerPriceDate } from '@/features/catalogo/lib/dealer-vehicle-draft'
import type { DealerVehicleRow } from '@/features/catalogo/types'

/** El rótulo de uno de los cuatro tipos de USA. */
export function dealerTypeLabel(type: string): string {
  return VEHICLE_TYPE_OPTIONS.find((o) => o.key === type)?.label ?? type
}

/** Card del grid del catálogo dealer: portada, título, modelo/año, tipo y el precio sugerido con su fecha. */
export function DealerVehicleCard({
  vehicle: v,
  onOpen,
}: {
  vehicle: DealerVehicleRow
  onOpen: () => void
}) {
  const modelYear = [v.model, v.year].filter(Boolean).join(' · ')

  return (
    <div
      data-testid="dealer-vehicle-card"
      className="overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface) transition-shadow hover:shadow-md"
    >
      <button
        type="button"
        onClick={onOpen}
        className="block w-full text-left"
        aria-label={`Ver ${v.title}`}
      >
        <div className="relative aspect-[4/3] w-full bg-(--color-surface-2)">
          {v.cover_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={v.cover_url}
              alt={v.title}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-(--color-ink-faint)">
              <ImageOff size={28} />
            </span>
          )}
          {!v.is_active && (
            <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white">
              Archivada
            </span>
          )}
        </div>
        <div className="space-y-1 p-3">
          <p className="truncate text-sm font-semibold">{v.title}</p>
          <p className="truncate text-xs text-(--color-ink-faint)">
            {modelYear || '—'}
          </p>
          <div className="pt-1">
            <span className="badge text-[0.65rem]">
              {dealerTypeLabel(v.vehicle_type)}
            </span>
          </div>
          {v.dealer_price_usd != null ? (
            <p className="tabular pt-1 text-base font-bold text-(--color-copper)">
              {fmtUsd(v.dealer_price_usd)}
              {v.dealer_price_at && (
                <span className="ml-1.5 text-[0.7rem] font-normal text-(--color-ink-faint)">
                  al {fmtDealerPriceDate(v.dealer_price_at)}
                </span>
              )}
            </p>
          ) : (
            <p className="pt-1 text-xs text-(--color-ink-faint)">
              Sin precio sugerido
            </p>
          )}
        </div>
      </button>
    </div>
  )
}
