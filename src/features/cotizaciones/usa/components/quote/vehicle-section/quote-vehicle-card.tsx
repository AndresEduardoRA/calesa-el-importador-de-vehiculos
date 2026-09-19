'use client'

import { Car, Clock, Eye, FileClock, Pencil, User2, X } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { cn, fmtUsd, relativeTime } from '@/lib/utils'
import { auctionZoneTimes, DEFAULT_YARD_TZ } from '@/lib/dates'
import type { VehicleState } from '@/types/database'
import { QuotePickerRow } from '@/features/cotizaciones/components/quote-picker-row'
import type { VehicleQuoteLinkHistoryItem } from '@/features/cotizaciones/queries/vehicle-quote-link-history.client'
import { VehicleQuoteHistoryList } from './vehicle-quote-history-list'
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
 * Card de un vehículo del selector (tab Vehículos), sobre la fila genérica
 * `QuotePickerRow`. La misma card sirve para las filas de la lista y para el
 * vehículo ya vinculado (`selected`): mismos datos y misma estructura, solo
 * se diferencian por el resaltado y los controles de editar/desvincular.
 */
export function QuoteVehicleCard({
  vehicle: v,
  state,
  selected = false,
  vehicleIncomplete,
  deliveredWarning,
  quoteHistory,
  onPreviewQuote,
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
  quoteHistory?: VehicleQuoteLinkHistoryItem[] | undefined
  onPreviewQuote?: ((quoteId: string) => void) | undefined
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
      <QuotePickerRow
        selected={selected}
        onSelect={onSelect}
        onOpenDetail={onOpenDetail}
        leading={
          v.image_url ? (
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
          )
        }
        title={
          <>
            <h4 className="truncate text-sm font-medium">{v.name}</h4>
            {state && <StatePill name={state.name} color={state.color} />}
          </>
        }
        meta={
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
        }
        extra={
          selected &&
          vehicleIncomplete && (
            <p className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-orange-500">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
              Faltan datos del vehículo
            </p>
          )
        }
        actions={
          <>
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
          </>
        }
      />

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

      {selected &&
        quoteHistory &&
        quoteHistory.length > 0 &&
        onPreviewQuote && (
          <VehicleQuoteHistoryList
            items={quoteHistory}
            onSelect={onPreviewQuote}
          />
        )}
    </div>
  )
}
