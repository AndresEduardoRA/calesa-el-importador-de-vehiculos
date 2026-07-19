'use client'

import Link from 'next/link'
import { Car, Gavel, Clock, FileText, Share2, Plus, User } from 'lucide-react'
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
import { auctionTimeFmt, newQuoteHref } from './lib/list-helpers'

/** Tarjeta de un vehículo en la grilla del inventario. */
export function VehicleCard({
  vehicle: v,
  state: st,
  res,
  latestQuote,
  creatorName,
  exchangeMode,
  onOpenDetail,
  onOpenPhotos,
  onShare,
}: {
  vehicle: Vehicle
  state: VehicleState | null | undefined
  res: ResSummary | undefined
  latestQuote: QuoteWithLinks | undefined
  creatorName: string | undefined
  exchangeMode: ExchangeMode
  onOpenDetail: () => void
  onOpenPhotos: (images: string[]) => void
  onShare: () => void
}) {
  const auctionLive =
    v.auction_end_at && new Date(v.auction_end_at) > new Date()
  const yardTz = v.yard_time_zone || DEFAULT_YARD_TZ
  const auctionWallClock = parseWallClock(v.auction_end_at)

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
      className="group cursor-pointer text-left"
    >
      <div className="card overflow-hidden transition-all group-hover:border-(--color-line-strong) group-hover:shadow-md">
        <div
          className={`relative aspect-16/10 bg-(--color-surface-2)${v.image_url ? ' cursor-zoom-in' : ''}`}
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

          {auctionLive && (
            <span className="absolute left-2 top-2 flex items-center gap-1 rounded bg-(--color-rust) px-2 py-0.5 text-[0.65rem] font-semibold text-white">
              <Gavel size={11} />
              En subasta
            </span>
          )}

          <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[0.65rem] font-medium text-white">
            Lote {v.lot}
          </span>
        </div>

        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold leading-tight">{v.name}</h3>

            <div className="flex shrink-0 items-center gap-1.5">
              {res?.has_confirmed && (
                <span className="badge badge-pine text-[0.65rem]">
                  reservado
                </span>
              )}

              {!res?.has_confirmed && res && res.pending > 0 && (
                <span className="badge text-[0.65rem]">
                  {res.pending} reserva{res.pending > 1 ? 's' : ''} pend.
                </span>
              )}

              <StatePill name={st?.name ?? null} color={st?.color} />
            </div>
          </div>

          <div className="mt-1 flex items-center gap-2 text-xs text-(--color-ink-faint)">
            <span>{v.year ?? '—'}</span>

            {v.color && <span>· {v.color}</span>}

            {creatorName && (
              <span className="ml-auto flex items-center gap-1">
                <User size={10} />
                {creatorName}
              </span>
            )}
          </div>

          <div className="mt-3 flex items-end justify-between">
            <div className="flex flex-col gap-0.5">
              {(() => {
                if (!latestQuote) {
                  return null
                }
                const mode = latestQuote.exchange_mode ?? exchangeMode
                const usd =
                  mode === 'official'
                    ? latestQuote.computed_total_usd
                    : latestQuote.computed_total_usd_blue
                if (usd == null) {
                  return null
                }
                return (
                  <>
                    <span className="text-[0.65rem] font-medium uppercase tracking-[0.12em] text-(--color-rust)/70">
                      Última cot.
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
                    <span className="flex min-w-0 items-center gap-1 text-xs text-(--color-ink-faint) mt-0.5">
                      <User size={11} className="shrink-0" />
                      <span className="truncate">
                        {latestQuote.creator?.full_name ??
                          latestQuote.creator?.handle ??
                          '—'}
                      </span>
                    </span>
                  </>
                )
              })()}
            </div>

            {auctionLive && auctionWallClock && (
              <div className="flex flex-col items-end gap-1">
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

          <div
            className="mt-3 border-t border-(--color-line) pt-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1.5">
              <Link
                href={newQuoteHref(v)}
                className="btn btn-primary btn-sm flex-1 justify-center gap-1 text-xs"
              >
                <Plus size={12} />
                {latestQuote ? 'Nueva cotización' : 'Cotizar ahora'}
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-sm gap-1 text-xs"
                title="Compartir"
                onClick={onShare}
              >
                <Share2 size={12} />
              </button>
            </div>
            {latestQuote && (
              <Link
                href={`/cotizaciones?vehicle_id=${v.id}`}
                className="mt-2 btn btn-ghost btn-sm w-full justify-center gap-1 text-xs"
              >
                <FileText size={12} />
                Ver cotizaciones
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
