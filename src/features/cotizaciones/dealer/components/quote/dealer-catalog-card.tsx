'use client'

import { ArrowRight, ImageOff, Pencil, X } from 'lucide-react'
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
        // Crece con el contenido: a 390 px, con la imagen y los tres botones al lado el título se quedaba sin ancho.
        heightClassName="min-h-24"
        onSelect={onSelect}
        onOpenDetail={selected ? undefined : onOpenDetail}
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
          <h4 className="line-clamp-2 min-w-0 break-words text-sm leading-tight font-medium">
            {v.title}
          </h4>
        }
        meta={
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-(--color-ink-faint)">
            {!v.is_active && (
              <span className="badge text-[10px]">Archivada</span>
            )}
            {v.dealer_price_usd != null && (
              <span className="tabular font-medium text-(--color-copper)">
                {fmtUsd(v.dealer_price_usd)}
                {v.dealer_price_at && (
                  <span className="ml-1 font-normal text-(--color-ink-faint)">
                    al {fmtDealerPriceDate(v.dealer_price_at)}
                  </span>
                )}
              </span>
            )}
            <span>{dealerTypeLabel(v.vehicle_type)}</span>
            {modelYear && <span className="break-words">{modelYear}</span>}
          </div>
        }
        // La vinculada lleva sus botones en una fila propia, bajo el texto: al costado no cabían.
        extra={
          selected && (onEditVehicle || onUnlinkVehicle || onOpenDetail) ? (
            <div
              className="flex justify-end gap-1 pt-1"
              onClick={(e) => e.stopPropagation()}
            >
              {onEditVehicle && (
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
              {onUnlinkVehicle && (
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
              {onOpenDetail && (
                <button
                  type="button"
                  onClick={onOpenDetail}
                  className="btn btn-ghost btn-sm"
                  title="Ver detalle"
                  aria-label="Ver detalle"
                >
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          ) : undefined
        }
      />
    </div>
  )
}
