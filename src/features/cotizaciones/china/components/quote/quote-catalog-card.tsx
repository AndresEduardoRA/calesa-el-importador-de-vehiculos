'use client'

import { ImageOff, Pencil, X } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { QuotePickerRow } from '@/features/cotizaciones/components/quote-picker-row'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * Card de un ítem del catálogo China dentro del selector del cotizador, sobre
 * la fila genérica `QuotePickerRow` — mismo patrón que `QuoteVehicleCard`
 * (tab Vehículos, USA): click en la fila selecciona, la flecha abre el
 * detalle y editar/desvincular solo aparecen en el ítem ya seleccionado.
 */
export function QuoteCatalogCard({
  vehicle: v,
  selected = false,
  onSelect,
  onOpenDetail,
  onEditVehicle,
  onUnlinkVehicle,
}: {
  vehicle: CatalogVehicleCard
  selected?: boolean
  onSelect: () => void
  onOpenDetail?: (() => void) | undefined
  onEditVehicle?: (() => void) | undefined
  onUnlinkVehicle?: (() => void) | undefined
}) {
  return (
    <QuotePickerRow
      selected={selected}
      onSelect={onSelect}
      onOpenDetail={onOpenDetail}
      leading={
        v.images[0]?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={v.images[0].url}
            alt=""
            className="h-16 w-20 shrink-0 rounded-md object-cover"
          />
        ) : (
          <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-md bg-(--color-surface-2) text-(--color-ink-faint)">
            <ImageOff size={20} />
          </div>
        )
      }
      title={<h4 className="truncate text-sm font-medium">{v.description}</h4>}
      meta={
        <div className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-xs text-(--color-ink-faint)">
          {v.purchase_price_china != null && (
            <span className="shrink-0 tabular font-medium text-(--color-copper)">
              {fmtUsd(v.purchase_price_china)}
            </span>
          )}
          {v.condition && (
            <span className="shrink-0">
              {v.condition === 'new' ? 'Nuevo' : 'Usado'}
            </span>
          )}
          {v.model && <span className="truncate">{v.model}</span>}
        </div>
      }
      actions={
        <>
          {selected && onEditVehicle && (
            <button
              type="button"
              onClick={onEditVehicle}
              className="btn btn-ghost btn-sm"
              title="Editar ítem del catálogo"
            >
              <Pencil size={14} />
            </button>
          )}
          {selected && onUnlinkVehicle && (
            <button
              type="button"
              onClick={onUnlinkVehicle}
              className="btn btn-ghost btn-sm"
              title="Desvincular del catálogo"
            >
              <X size={14} />
            </button>
          )}
        </>
      }
    />
  )
}
