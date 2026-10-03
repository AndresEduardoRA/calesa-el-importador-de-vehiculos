'use client'

import { Car, Clock } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import {
  VisitedBadge,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import {
  PublishedBadge,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { fmtUsd, fmtBob } from '@/lib/utils'
import { auctionZoneTimes, DEFAULT_YARD_TZ } from '@/lib/dates'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle, VehicleState } from '@/types/database'
import type { ResSummary } from '@/features/vehiculos/types'

/**
 * Tarjeta de un vehículo en la grilla del inventario. Altura fija: solo
 * prioridad 1 (foto, título, lote, precio actual, estado, hora de subasta).
 * Todo lo demás vive en el drawer que abre "Ver detalles".
 */
export function VehicleCard({
  vehicle: v,
  state: st,
  res,
  firstQuote,
  exchangeMode,
  visitedAt,
  isLastVisited,
  webVisibility,
  onOpenDetail,
}: {
  vehicle: Vehicle
  state: VehicleState | null | undefined
  res: ResSummary | undefined
  /** La primera cotización del vehículo (la más antigua), no la más reciente. */
  firstQuote: QuoteWithLinks | undefined
  exchangeMode: ExchangeMode
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" del kind `vehicle`. Lo baja el listado. */
  isLastVisited?: boolean
  /**
   * Estado de vitrina web, resuelto por el listado (`usaWebVisibility`). En
   * USA casi todos los vehículos nacen con `is_public = true` y aun así no se
   * ven, porque su fase no es vitrina: el badge existe para que eso no sea un
   * misterio desde la grilla.
   */
  webVisibility?: WebVisibility | undefined
  onOpenDetail: () => void
}) {
  const visited = visitedAt != null
  const auctionLive =
    v.auction_end_at != null && new Date(v.auction_end_at) > new Date()
  const yardTz = v.yard_time_zone || DEFAULT_YARD_TZ
  const auctionTimes = auctionZoneTimes(
    v.auction_end_at,
    v.yard_time_zone,
    'short',
  )

  const mode = firstQuote?.exchange_mode ?? exchangeMode
  const resolved = firstQuote
    ? rateForMode(
        mode,
        {
          official: firstQuote.computed_total_usd,
          parallel: firstQuote.computed_total_usd_blue,
        },
        FALLBACK_QUOTE_EXCHANGE_LABELS,
      )
    : null
  const usd = resolved?.rate ?? null
  const modeLabel = resolved?.label ?? null

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpenDetail}
      onKeyDown={(e) => {
        // Sólo si el foco está en la card: los keydown de un modal o botón interno suben hasta acá.
        if (e.target !== e.currentTarget) {
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpenDetail()
        }
      }}
      className="group flex h-full cursor-pointer flex-col text-left"
    >
      <div
        className={`card flex h-full flex-col overflow-hidden transition-all group-hover:border-(--color-line-strong) group-hover:shadow-md ${visitedCardClass(visited)}`}
      >
        <div
          className={`relative aspect-16/10 shrink-0 bg-(--color-surface-2)`}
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

          {visitedAt != null && (
            <span className="absolute left-2 top-2">
              <VisitedBadge at={visitedAt} last={isLastVisited} onImage />
            </span>
          )}
        </div>

        <div className="flex h-[168px] flex-col gap-2 overflow-hidden p-4">
          <div className="flex items-start justify-between gap-2">
            <h3
              className={`flex min-w-0 items-center gap-1.5 font-semibold leading-tight ${visitedTitleClass(visited)}`}
            >
              {visited && <VisitedDot />}
              <span className="line-clamp-1">{v.name}</span>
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

          {webVisibility && (
            <div>
              <PublishedBadge
                visibility={webVisibility}
                className="!text-[0.65rem]"
              />
            </div>
          )}

          <div className="flex flex-1 items-end justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              {usd != null ? (
                <>
                  <span className="text-[0.65rem] font-medium uppercase tracking-[0.12em] text-(--color-rust)/70">
                    Precio estimado
                  </span>
                  <span className="tabular text-lg font-semibold leading-none text-(--color-copper)">
                    {fmtUsd(usd)}
                  </span>
                  {mode === 'both' &&
                    firstQuote?.computed_total_bob != null && (
                      <span className="text-xs text-(--color-ink-faint) tabular-nums">
                        {fmtBob(firstQuote.computed_total_bob)}
                      </span>
                    )}
                  {modeLabel != null && (
                    <span className="text-[0.6rem] text-(--color-ink-faint)">
                      {modeLabel}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs italic text-(--color-ink-faint)">
                  Sin cotizaciones
                </span>
              )}
            </div>

            {auctionLive && auctionTimes && (
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span
                  className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-0.5 text-[0.65rem] font-medium text-(--color-rust)"
                  title={`Hora del yard (${yardTz})`}
                >
                  <Clock size={11} />
                  {auctionTimes.yard}
                  <span className="font-normal opacity-70">(yard)</span>
                </span>
                <span
                  className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-0.5 text-[0.65rem] font-medium text-(--color-rust)"
                  title="Hora de Bolivia (UTC-4)"
                >
                  <Clock size={11} />
                  {auctionTimes.bolivia}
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
