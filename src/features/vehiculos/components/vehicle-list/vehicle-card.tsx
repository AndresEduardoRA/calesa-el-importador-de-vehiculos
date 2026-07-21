'use client'

import { Car, Clock } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { fmtUsd, fmtBob } from '@/lib/utils'
import { parseWallClock, shiftZone, DEFAULT_YARD_TZ } from '@/lib/dates'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle, VehicleState } from '@/types/database'
import type { ResSummary } from '@/features/vehiculos/types'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import { auctionTimeFmt } from './lib/list-helpers'

/**
 * Tarjeta de un vehículo en la grilla del inventario. Altura fija: solo
 * prioridad 1 (foto, título, lote, precio actual, estado, hora de subasta).
 * Todo lo demás vive en el drawer que abre "Ver detalles".
 */
export function VehicleCard({
  vehicle: v,
  state: st,
  res,
  latestQuote,
  exchangeMode,
  onOpenDetail,
  onOpenPhotos,
}: {
  vehicle: Vehicle
  state: VehicleState | null | undefined
  res: ResSummary | undefined
  latestQuote: QuoteWithLinks | undefined
  exchangeMode: ExchangeMode
  onOpenDetail: () => void
  onOpenPhotos: (images: string[]) => void
}) {
  const auctionLive =
    v.auction_end_at && new Date(v.auction_end_at) > new Date()
  const yardTz = v.yard_time_zone || DEFAULT_YARD_TZ
  const auctionWallClock = parseWallClock(v.auction_end_at)

  const mode = latestQuote?.exchange_mode ?? exchangeMode
  const usd = latestQuote
    ? mode === 'official'
      ? latestQuote.computed_total_usd
      : latestQuote.computed_total_usd_blue
    : null

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpenDetail}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpenDetail()
        }
      }}
      className="group flex h-full cursor-pointer flex-col text-left"
    >
      <div className="card flex h-full flex-col overflow-hidden transition-all group-hover:border-(--color-line-strong) group-hover:shadow-md">
        <div
          className={`relative aspect-16/10 shrink-0 bg-(--color-surface-2)${v.image_url ? ' cursor-zoom-in' : ''}`}
          onClick={(e) => {
            const imgs = vehicleImageUrls(v)
            if (imgs.length > 0) {
              e.stopPropagation()
              onOpenPhotos(imgs)
            }
          }}
        >
          {v.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={v.image_url}
              alt={v.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-(--color-ink-faint)">
              <Car size={36} />
            </div>
          )}

          <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[0.65rem] font-medium text-white">
            Lote {v.lot}
          </span>
        </div>

        <div className="flex h-[168px] flex-col gap-2 overflow-hidden p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-1 font-semibold leading-tight">
              {v.name}
            </h3>

            <div className="flex shrink-0 items-center gap-1.5">
              {res?.has_confirmed && (
                <span className="badge badge-pine text-[0.65rem]">
                  reservado
                </span>
              )}
              {!res?.has_confirmed && res && res.pending > 0 && (
                <span className="badge text-[0.65rem]">
                  {res.pending} pend.
                </span>
              )}
              <StatePill name={st?.name ?? null} color={st?.color} />
            </div>
          </div>

          <div className="flex flex-1 items-end justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              {usd != null ? (
                <>
                  <span className="text-[0.65rem] font-medium uppercase tracking-[0.12em] text-(--color-rust)/70">
                    Precio actual
                  </span>
                  <span className="tabular text-lg font-semibold leading-none text-(--color-copper)">
                    {fmtUsd(usd)}
                  </span>
                  {mode === 'both' &&
                    latestQuote?.computed_total_bob != null && (
                      <span className="text-xs text-(--color-ink-faint) tabular-nums">
                        {fmtBob(latestQuote.computed_total_bob)}
                      </span>
                    )}
                  {mode !== 'both' && (
                    <span className="text-[0.6rem] text-(--color-ink-faint)">
                      {mode === 'official' ? 'Oficial' : 'Paralelo'}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs italic text-(--color-ink-faint)">
                  Sin cotizaciones
                </span>
              )}
            </div>

            {auctionLive && auctionWallClock && (
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span
                  className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-0.5 text-[0.65rem] font-medium text-(--color-rust)"
                  title={`Hora del yard (${yardTz})`}
                >
                  <Clock size={11} />
                  {auctionTimeFmt.format(auctionWallClock)}
                  <span className="font-normal opacity-70">(yard)</span>
                </span>
                <span
                  className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-0.5 text-[0.65rem] font-medium text-(--color-rust)"
                  title="Hora de Bolivia (UTC-4)"
                >
                  <Clock size={11} />
                  {auctionTimeFmt.format(
                    shiftZone(auctionWallClock, yardTz, 'America/La_Paz'),
                  )}
                  <span className="font-normal opacity-70">(Bolivia)</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
