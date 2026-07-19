'use client'

import { Car, ChevronDown, Heart, User2 } from 'lucide-react'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { StatusSemaphore } from '@/features/cotizaciones/list/components/status-semaphore'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'

/** Fila-resumen del ítem (botón que expande/colapsa el acordeón). */
export function QuoteAccordionSummary({
  quote,
  expanded,
  onToggle,
  localStatus,
  titleText,
  isChina,
  resolvedExchangeMode,
  live,
  localFavCount,
  isFav,
  isAdminOrOwner,
}: {
  quote: QuoteWithLinks
  expanded: boolean
  onToggle: () => void
  localStatus: string
  titleText: string | null | undefined
  isChina: boolean
  resolvedExchangeMode: ExchangeMode
  live: boolean
  localFavCount: number
  isFav: boolean
  isAdminOrOwner: boolean
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-(--color-surface-2)"
    >
      <StatusSemaphore
        status={localStatus}
        reportsCount={quote.reports_count}
      />

      {/* Vehicle thumbnail */}
      {quote.vehicle?.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={quote.vehicle.image_url}
          alt=""
          className="h-10 w-14 shrink-0 rounded object-cover"
        />
      ) : (
        <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-2)">
          <Car size={16} className="text-(--color-ink-faint)" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            {titleText ? (
              <span className="block truncate font-semibold leading-snug">
                {titleText}
              </span>
            ) : (
              <span className="block text-sm text-(--color-ink-faint) italic">
                Sin título
              </span>
            )}
          </div>

          <span
            className={`badge shrink-0 text-[11px] ${
              isChina ? 'badge-pine' : 'badge-copper'
            }`}
          >
            {isChina ? 'China' : 'USA'}
          </span>

          {quote.lead && (
            <div className="flex shrink-0 items-center gap-1 text-sm text-(--color-ink-soft)">
              <User2 size={13} className="shrink-0" />
              <span className="truncate">{quote.lead.full_name}</span>
            </div>
          )}
        </div>

        <p className="mt-0.5 text-xs text-(--color-ink-faint)">
          {relativeTime(quote.created_at)}
        </p>
      </div>

      <div className="shrink-0 text-right">
        {resolvedExchangeMode === 'official' ? (
          <>
            <p className="mb-0.5 text-[10px] leading-none uppercase tracking-wider text-(--color-ink-faint)">
              Oficial
            </p>
            <p className="text-sm font-semibold tabular-nums">
              {fmtUsd(quote.computed_total_usd ?? 0, live)}
            </p>
          </>
        ) : (
          <>
            {resolvedExchangeMode === 'blue' && (
              <p className="mb-0.5 text-[10px] leading-none uppercase tracking-wider text-(--color-ink-faint)">
                Paralelo
              </p>
            )}
            <p className="text-sm font-semibold tabular-nums">
              {fmtUsd(quote.computed_total_usd_blue ?? 0, live)}
            </p>
          </>
        )}

        {resolvedExchangeMode === 'both' && (
          <p className="text-xs tabular-nums text-(--color-ink-soft)">
            {fmtBob(quote.computed_total_bob ?? 0, live)}
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        {localFavCount > 0 && (
          <span className="flex items-center gap-1 text-xs text-(--color-ink-faint)">
            <Heart
              size={11}
              fill={isFav ? 'currentColor' : 'none'}
              className={isFav ? 'text-(--color-rust)' : ''}
            />
            {localFavCount}
          </span>
        )}

        {isAdminOrOwner && (quote.reports_count ?? 0) > 0 && (
          <span className="badge badge-rust text-[10px]">
            {quote.reports_count} rep.
          </span>
        )}
      </div>

      <ChevronDown
        size={18}
        className={`shrink-0 text-(--color-ink-faint) transition-transform duration-300 ${
          expanded ? 'rotate-180' : ''
        }`}
      />
    </button>
  )
}
