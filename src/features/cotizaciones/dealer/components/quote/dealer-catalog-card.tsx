'use client'

import { ImageOff, Pencil, X } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { QuotePickerRow } from '@/features/cotizaciones/components/quote-picker-row'
import { dealerTypeLabel } from '@/features/catalogo/components/dealer-vehicle-card'
import { fmtDealerPriceDate } from '@/features/catalogo/lib/dealer-vehicle-draft'
import type { DealerVehicleRow } from '@/features/catalogo/types'

/**
 * Card de una ficha del catálogo dealer dentro del selector del cotizador, sobre la
 * fila genérica `QuotePickerRow` (como `QuoteCatalogCard` de China): clic en la fila
 * elige, la flecha abre el detalle, y editar/desvincular sólo aparecen en la ya
 * vinculada. Una ficha archivada lleva su etiqueta «Archivada».
 */
export function DealerCatalogCard({
  vehicle: v,
  selected = false,
  onSelect,
  onOpenDetail,
  onEditVehicle,
  onUnlinkVehicle,
}: {
  vehicle: DealerVehicleRow
  selected?: boolean
  onSelect: () => void
  onOpenDetail?: (() => void) | undefined
  onEditVehicle?: (() => void) | undefined
  onUnlinkVehicle?: (() => void) | undefined
}) {
  const modelYear = [v.model, v.year].filter(Boolean).join(' · ')

  return (
    <div data-testid="dealer-picker-card" data-selected={selected || undefined}>
      <QuotePickerRow
        selected={selected}
        selectedLabel="Vinculada"
        onSelect={onSelect}
        onOpenDetail={onOpenDetail}
        leading={
          v.cover_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={v.cover_url}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-16 w-20 shrink-0 rounded-md object-cover"
            />
          ) : (
            <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-md bg-(--color-surface-2) text-(--color-ink-faint)">
              <ImageOff size={20} />
            </div>
          )
        }
        title={
          <>
            <h4 className="truncate text-sm font-medium">{v.title}</h4>
            {!v.is_active && (
              <span className="badge shrink-0 text-[10px]">Archivada</span>
            )}
          </>
        }
        meta={
          <div className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-xs text-(--color-ink-faint)">
            {v.dealer_price_usd != null && (
              <span className="shrink-0 tabular font-medium text-(--color-copper)">
                {fmtUsd(v.dealer_price_usd)}
                {v.dealer_price_at && (
                  <span className="ml-1 font-normal text-(--color-ink-faint)">
                    al {fmtDealerPriceDate(v.dealer_price_at)}
                  </span>
                )}
              </span>
            )}
            <span className="shrink-0">{dealerTypeLabel(v.vehicle_type)}</span>
            {modelYear && <span className="truncate">{modelYear}</span>}
          </div>
        }
        actions={
          <>
            {selected && onEditVehicle && (
              <button
                type="button"
                onClick={onEditVehicle}
                className="btn btn-ghost btn-sm"
                title="Editar la ficha"
                aria-label="Editar la ficha"
              >
                <Pencil size={14} />
              </button>
            )}
            {selected && onUnlinkVehicle && (
              <button
                type="button"
                onClick={onUnlinkVehicle}
                className="btn btn-ghost btn-sm"
                title="Desvincular de la ficha"
                aria-label="Desvincular de la ficha"
              >
                <X size={14} />
              </button>
            )}
          </>
        }
      />
    </div>
  )
}
