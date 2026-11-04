'use client'

import { ExternalLink, ImageOff } from 'lucide-react'
import { fmtDate, fmtUsd } from '@/lib/utils'
import { dealerTypeLabel } from '@/features/catalogo/components/dealer-vehicle-card'
import { fmtDealerPriceDate } from '@/features/catalogo/lib/dealer-vehicle-draft'
import type { DealerVehicleDetail } from '@/features/catalogo/types'

/** Todo lo que la ficha sabe: los datos del auto, de dónde sale y quién la cargó. */
export function ResumenTab({ detail }: { detail: DealerVehicleDetail }) {
  const v = detail.vehicle
  const cover = detail.images[0]?.url

  const rows: [string, string][] = [
    ['Tipo', dealerTypeLabel(v.vehicle_type)],
    ...(v.brand ? [['Marca', v.brand] as [string, string]] : []),
    ...(v.model ? [['Modelo', v.model] as [string, string]] : []),
    ...(v.year != null ? [['Año', String(v.year)] as [string, string]] : []),
    ...(v.trim ? [['Versión', v.trim] as [string, string]] : []),
    ...(v.mileage_mi != null
      ? [['Millas', v.mileage_mi.toLocaleString('es-BO')] as [string, string]]
      : []),
    ...(v.color ? [['Color', v.color] as [string, string]] : []),
    ...(v.vin ? [['VIN', v.vin] as [string, string]] : []),
    ...(v.dealer_name ? [['Dealer', v.dealer_name] as [string, string]] : []),
    ...(v.dealer_location
      ? [['Ubicación', v.dealer_location] as [string, string]]
      : []),
  ]

  return (
    <div className="space-y-4">
      <div className="aspect-video overflow-hidden rounded-lg bg-(--color-surface-2)">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cover}
            alt={v.title}
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-(--color-ink-faint)">
            <ImageOff size={28} />
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {v.dealer_price_usd != null ? (
          <>
            <span
              data-testid="dealer-price"
              className="tabular text-2xl font-bold text-(--color-copper)"
            >
              {fmtUsd(v.dealer_price_usd)}
            </span>
            {v.dealer_price_at && (
              <span
                data-testid="dealer-price-at"
                className="text-sm text-(--color-ink-soft)"
              >
                al {fmtDealerPriceDate(v.dealer_price_at)}
              </span>
            )}
          </>
        ) : (
          <span className="text-sm text-(--color-ink-faint)">
            Sin precio sugerido
          </span>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-(--color-line) pt-4 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-(--color-ink-faint)">{label}</dt>
            <dd className="truncate font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      {v.listing_url && (
        <a
          href={v.listing_url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 truncate text-sm text-(--color-copper-ink) underline-offset-2 hover:underline"
        >
          <ExternalLink size={13} className="shrink-0" />
          <span className="truncate">Ver el anuncio del dealer</span>
        </a>
      )}

      {v.note && (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 text-sm text-(--color-ink-soft)">
          {v.note}
        </p>
      )}

      <p className="text-xs text-(--color-ink-faint)">
        Cargada
        {detail.creatorName ? ` por ${detail.creatorName}` : ''} el{' '}
        {fmtDate(v.created_at)}
      </p>
    </div>
  )
}
