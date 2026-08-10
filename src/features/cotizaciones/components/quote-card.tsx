'use client'

import { Car, Heart, Layers, User2 } from 'lucide-react'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { StatusSemaphore } from '@/features/cotizaciones/list/components/status-semaphore'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'

const STATUS_BORDER: Record<string, string> = {
  active: '3px solid var(--color-pine)',
  reported: '3px solid var(--color-amber)',
  invalid: '3px solid var(--color-rust)',
}

/** Card del listado de cotizaciones — abre el drawer de detalle al hacer clic. */
export function QuoteCard({
  quote,
  status,
  favCount,
  isFav,
  isAdminOrOwner,
  exchangeMode,
  live,
  siblingCount,
  onOpen,
}: {
  quote: QuoteDetail
  /** Estado optimista: puede adelantarse al de la fila mientras guarda. */
  status: string
  favCount: number
  isFav: boolean
  isAdminOrOwner: boolean
  exchangeMode: ExchangeMode
  live: boolean
  /**
   * Cuántas cotizaciones tiene el vehículo en total. El listado colapsa a la
   * más reciente, así que con más de una se avisa de que hay historial.
   */
  siblingCount?: number | undefined
  onOpen: () => void
}) {
  const isChina = quote.import_source === 'china'
  const titleText = quote.title ?? quote.vehicle?.name

  return (
    <button
      type="button"
      onClick={onOpen}
      className="card flex w-full flex-col items-stretch gap-3 p-4 text-left transition-colors hover:border-(--color-copper) hover:bg-(--color-surface-2) sm:flex-row sm:items-center"
      style={{ borderLeft: STATUS_BORDER[status] }}
    >
      <div className="flex min-w-0 items-center gap-3 sm:contents">
        <StatusSemaphore status={status} reportsCount={quote.reports_count} />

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
                <span className="block truncate leading-snug font-semibold">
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
              <div className="flex min-w-0 shrink items-center gap-1 text-sm text-(--color-ink-soft)">
                <User2 size={13} className="shrink-0" />
                <span className="truncate">{quote.lead.full_name}</span>
              </div>
            )}
          </div>

          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-(--color-ink-faint)">
            <span>{relativeTime(quote.created_at)}</span>
            {siblingCount != null && siblingCount > 1 && (
              <span className="flex items-center gap-1 text-(--color-ink-soft)">
                <Layers size={11} />
                {siblingCount} cotizaciones de este vehículo
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 sm:contents">
        <div className="shrink-0 text-right">
          {exchangeMode === 'official' ? (
            <>
              <p className="mb-0.5 text-[10px] leading-none tracking-wider text-(--color-ink-faint) uppercase">
                Oficial
              </p>
              <p className="text-sm font-semibold tabular-nums">
                {fmtUsd(quote.computed_total_usd ?? 0, live)}
              </p>
            </>
          ) : (
            <>
              {exchangeMode === 'blue' && (
                <p className="mb-0.5 text-[10px] leading-none tracking-wider text-(--color-ink-faint) uppercase">
                  Paralelo
                </p>
              )}
              <p className="text-sm font-semibold tabular-nums">
                {fmtUsd(quote.computed_total_usd_blue ?? 0, live)}
              </p>
            </>
          )}

          {exchangeMode === 'both' && (
            <p className="text-xs tabular-nums text-(--color-ink-soft)">
              {fmtBob(quote.computed_total_bob ?? 0, live)}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1">
          {favCount > 0 && (
            <span className="flex items-center gap-1 text-xs text-(--color-ink-faint)">
              <Heart
                size={11}
                fill={isFav ? 'currentColor' : 'none'}
                className={isFav ? 'text-(--color-rust)' : ''}
              />
              {favCount}
            </span>
          )}

          {isAdminOrOwner && (quote.reports_count ?? 0) > 0 && (
            <span className="badge badge-rust text-[10px]">
              {quote.reports_count} rep.
            </span>
          )}
        </div>
      </div>
    </button>
  )
}
