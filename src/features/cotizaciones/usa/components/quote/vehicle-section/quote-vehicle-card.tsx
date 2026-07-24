'use client'

import { Car, Check, Clock } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { cn, fmtUsd, relativeTime } from '@/lib/utils'
import { auctionZoneTimes, DEFAULT_YARD_TZ } from '@/lib/dates'
import type { QuotePickerVehicle } from '@/features/cotizaciones/types'
import type { VehicleState } from '@/types/database'

/**
 * Card de un vehículo en subasta dentro del selector del cotizador. Info clave
 * para quien cotiza: foto, lote, precio, estado y cierre de subasta (yard). El
 * cuerpo abre el detalle; el botón "Seleccionar" lo vincula a la cotización.
 */
export function QuoteVehicleCard({
  vehicle: v,
  state,
  isSelected,
  onSelect,
  onOpenDetail,
}: {
  vehicle: QuotePickerVehicle
  state: Pick<VehicleState, 'id' | 'name' | 'color'> | undefined
  isSelected: boolean
  onSelect: () => void
  onOpenDetail: () => void
}) {
  const yardTz = v.yard_time_zone || DEFAULT_YARD_TZ
  const auctionTimes = auctionZoneTimes(
    v.auction_end_at,
    v.yard_time_zone,
    'short',
  )
  const price = v.buy_now_price ?? v.estimated_retail_value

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
        {v.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={v.image_url}
            alt=""
            className="h-16 w-20 shrink-0 rounded-md object-cover"
          />
        ) : (
          <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-md bg-(--color-surface-2) text-(--color-ink-faint)">
            <Car size={22} />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <h4 className="line-clamp-2 text-sm leading-tight font-medium">
              {v.name}
            </h4>
            <StatePill name={state?.name ?? null} color={state?.color} />
          </div>
          <p className="text-xs text-(--color-ink-faint)">Lote {v.lot}</p>
          <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1">
            {price != null && (
              <span className="tabular text-sm font-semibold text-(--color-copper)">
                {fmtUsd(price)}
              </span>
            )}
            {auctionTimes && (
              <span
                className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-1.5 py-0.5 text-[0.65rem] font-medium text-(--color-rust)"
                title={`Cierre de subasta · yard (${yardTz})`}
              >
                <Clock size={10} />
                {auctionTimes.yard}
              </span>
            )}
          </div>
        </div>
      </button>

      <div className="flex items-center justify-between gap-2 border-t border-(--color-line) px-3 py-2">
        <span className="text-[0.7rem] text-(--color-ink-faint)">
          {v.last_quoted_at
            ? `Cotizado ${relativeTime(v.last_quoted_at)}`
            : 'Sin cotizaciones'}
        </span>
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
