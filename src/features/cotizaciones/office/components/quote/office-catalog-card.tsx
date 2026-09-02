'use client'

import { Building2, Pencil, X } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { QuotePickerRow } from '@/features/cotizaciones/components/quote-picker-row'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

/**
 * Card de un ítem del catálogo Oficina dentro del selector del cotizador,
 * sobre la fila genérica `QuotePickerRow` — mismo patrón que `QuoteCatalogCard`
 * (China): clic en la fila selecciona, la flecha abre el detalle y
 * editar/desvincular solo aparecen en el ítem ya seleccionado.
 */
export function OfficeCatalogCard({
  vehicle: v,
  selected = false,
  live,
  onSelect,
  onOpenDetail,
  onEditVehicle,
  onUnlinkVehicle,
}: {
  vehicle: OfficeVehicleCard
  selected?: boolean
  live: boolean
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
            <Building2 size={20} />
          </div>
        )
      }
      title={<h4 className="truncate text-sm font-medium">{v.title}</h4>}
      meta={
        <div className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-xs text-(--color-ink-faint)">
          {v.price_usd != null && (
            <span className="shrink-0 tabular font-medium text-(--color-copper)">
              {fmtUsd(v.price_usd, live)}
            </span>
          )}
          {[v.brand, v.model, v.year].filter(Boolean).length > 0 && (
            <span className="truncate">
              {[v.brand, v.model, v.year].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
      }
      actions={
        <>
          {selected && onEditVehicle && (
            <button
              type="button"
              onClick={onEditVehicle}
              className="btn btn-ghost btn-sm"
              title="Editar vehículo de oficina"
            >
              <Pencil size={14} />
            </button>
          )}
          {selected && onUnlinkVehicle && (
            <button
              type="button"
              onClick={onUnlinkVehicle}
              className="btn btn-ghost btn-sm"
              title="Desvincular de la oficina"
            >
              <X size={14} />
            </button>
          )}
        </>
      }
    />
  )
}
