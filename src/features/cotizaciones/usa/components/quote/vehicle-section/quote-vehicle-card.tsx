'use client'

import {
  ArrowRight,
  Car,
  Clock,
  Eye,
  FileClock,
  Pencil,
  User2,
  X,
} from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { cn, fmtUsd, relativeTime } from '@/lib/utils'
import { auctionZoneTimes, DEFAULT_YARD_TZ } from '@/lib/dates'
import type { VehicleState } from '@/types/database'
import type { DeliveredWarning } from './types'

/** Forma mínima que necesita la card: cubre tanto una fila de la lista
 * (`QuotePickerVehicle`, con todos los datos) como el vehículo vinculado
 * (`LinkedVehicle`, que puede no tener aún precio/subasta/estado si viene de
 * un scraping reciente o de alta manual). */
export interface QuoteVehicleCardVehicle {
  id?: string | undefined
  name: string
  lot: string
  image_url: string | null
  buy_now_price?: number | null | undefined
  estimated_retail_value?: number | null | undefined
  auction_end_at?: string | null | undefined
  yard_time_zone?: string | null | undefined
  last_quoted_at?: string | null | undefined
}

/**
 * Card de un vehículo del selector (tab Vehículos). La misma card sirve para
 * las filas de la lista y para el vehículo ya vinculado (`selected`): mismos
 * datos y misma estructura, solo se diferencian por el resaltado y los
 * controles de editar/desvincular. Clic en la card selecciona el vehículo;
 * la flecha de la derecha abre el detalle (única forma de navegar).
 */
export function QuoteVehicleCard({
  vehicle: v,
  state,
  selected = false,
  vehicleIncomplete,
  deliveredWarning,
  onSelect,
  onOpenDetail,
  onEditVehicle,
  onUnlinkVehicle,
}: {
  vehicle: QuoteVehicleCardVehicle
  state?: Pick<VehicleState, 'id' | 'name' | 'color'> | undefined
  selected?: boolean
  vehicleIncomplete?: boolean | undefined
  deliveredWarning?: DeliveredWarning | null | undefined
  onSelect: () => void
  onOpenDetail?: (() => void) | undefined
  onEditVehicle?: (() => void) | undefined
  onUnlinkVehicle?: (() => void) | undefined
}) {
  const yardTz = v.yard_time_zone || DEFAULT_YARD_TZ
  const auctionTimes = auctionZoneTimes(
    v.auction_end_at,
    v.yard_time_zone,
    'short',
  )
  const price = v.buy_now_price ?? v.estimated_retail_value

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect()
          }
        }}
        className={cn(
          'flex h-24 items-center gap-3 overflow-hidden rounded-lg border p-2.5 text-left transition-colors cursor-pointer',
          selected
            ? 'border-(--color-copper) bg-(--color-copper)/5 ring-1 ring-(--color-copper)'
            : 'border-(--color-line) hover:border-(--color-copper)/50 hover:bg-(--color-surface-2)',
        )}
      >
        {v.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={v.image_url}
            alt=""
            className="h-16 w-20 shrink-0 rounded object-cover"
          />
        ) : (
          <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded bg-(--color-surface-2) text-(--color-ink-faint)">
            <Car size={18} />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <h4 className="truncate text-sm font-medium">{v.name}</h4>
            {state && <StatePill name={state.name} color={state.color} />}
            {selected && (
              <span className="shrink-0 whitespace-nowrap rounded-full bg-(--color-copper)/15 px-2 py-0.5 text-[11px] font-medium text-(--color-copper)">
                Seleccionado
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-xs text-(--color-ink-faint)">
            <span className="shrink-0">Lote {v.lot}</span>
            {price != null && (
              <span className="shrink-0 tabular font-medium text-(--color-copper)">
                {fmtUsd(price)}
              </span>
            )}
            {auctionTimes && (
              <span
                className="flex shrink-0 items-center gap-0.5"
                title={`Cierre de subasta · yard (${yardTz})`}
              >
                <Clock size={10} />
                {auctionTimes.yard}
              </span>
            )}
            {v.last_quoted_at && (
              <span className="shrink-0">
                Cotizado {relativeTime(v.last_quoted_at)}
              </span>
            )}
          </div>
          {selected && vehicleIncomplete && (
            <p className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-orange-500">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
              Faltan datos del vehículo
            </p>
          )}
        </div>

        <div
          className="flex shrink-0 items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {selected && onEditVehicle && (
            <button
              type="button"
              onClick={onEditVehicle}
              className={cn(
                'btn btn-ghost btn-sm relative',
                vehicleIncomplete && 'text-orange-500',
              )}
              title={
                vehicleIncomplete
                  ? 'Editar vehículo (faltan datos)'
                  : 'Editar vehículo'
              }
            >
              <Pencil size={14} />
              {vehicleIncomplete && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-orange-500 ring-1 ring-(--color-surface)" />
              )}
            </button>
          )}
          {selected && onUnlinkVehicle && (
            <button
              type="button"
              onClick={onUnlinkVehicle}
              className="btn btn-ghost btn-sm"
              title="Desvincular"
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
              aria-label="Ver detalle del vehículo"
            >
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>

      {selected && deliveredWarning && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-300/70 bg-amber-50 px-3 py-2 text-sm dark:border-amber-700/50 dark:bg-amber-900/20">
          <FileClock
            size={16}
            className="shrink-0 text-amber-600 dark:text-amber-400"
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-amber-800 dark:text-amber-200">
              Ya tiene una cotización entregada.
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-amber-700 dark:text-amber-300/90">
              <User2 size={12} className="shrink-0" />
              <span>Por {deliveredWarning.author}</span>
              <span>·</span>
              <span>{relativeTime(deliveredWarning.createdAt)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={deliveredWarning.onPreview}
            className="btn btn-secondary btn-sm shrink-0"
          >
            <Eye size={14} />
            Previsualizar
          </button>
        </div>
      )}
    </div>
  )
}
