'use client'

import { Check, ImageOff } from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * Card de un ítem del catálogo China dentro del selector del cotizador. Estilo
 * consistente con la card de vehículos USA: el cuerpo abre el detalle y el botón
 * "Seleccionar" lo vincula a la cotización.
 */
export function QuoteCatalogCard({
  vehicle: v,
  isSelected,
  onSelect,
  onOpenDetail,
}: {
  vehicle: CatalogVehicleCard
  isSelected: boolean
  onSelect: () => void
  onOpenDetail: () => void
}) {
  return (
    <div
      className={cn(
        'card overflow-hidden transition-colors',
        isSelected && 'border-(--color-copper) ring-1 ring-(--color-copper)',
      )}
    >
      <button
        type="button"
        onClick={onOpenDetail}
        className="flex w-full items-stretch gap-3 p-3 text-left transition-colors hover:bg-(--color-surface-2)"
      >
        {v.images[0]?.url ? (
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
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h4 className="line-clamp-2 text-sm leading-tight font-medium">
            {v.description}
          </h4>
          {v.model && (
            <p className="truncate text-xs text-(--color-ink-faint)">
              {v.model}
            </p>
          )}
          <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1">
            {v.purchase_price_china != null && (
              <span className="tabular text-sm font-semibold text-(--color-copper)">
                {fmtUsd(v.purchase_price_china)}
              </span>
            )}
            {v.condition && (
              <span className="rounded-full bg-(--color-surface-3) px-1.5 py-0.5 text-[0.65rem] text-(--color-ink-soft)">
                {v.condition === 'new' ? 'Nuevo' : 'Usado'}
              </span>
            )}
          </div>
        </div>
      </button>

      <div className="flex items-center justify-end border-t border-(--color-line) px-3 py-2">
        <button
          type="button"
          onClick={onSelect}
          className={cn(
            'btn btn-sm gap-1',
            isSelected ? 'btn-copper' : 'btn-secondary',
          )}
        >
          {isSelected ? (
            <>
              <Check size={13} /> Seleccionado
            </>
          ) : (
            'Seleccionar'
          )}
        </button>
      </div>
    </div>
  )
}
