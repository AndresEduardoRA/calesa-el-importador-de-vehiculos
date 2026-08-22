'use client'

import { BadgeCheck, Car, Heart, Layers, User2 } from 'lucide-react'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { StatusSemaphore } from '@/features/cotizaciones/list/components/status-semaphore'
import {
  VisitedBadge,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import {
  IMPORT_SOURCE_BADGE,
  IMPORT_SOURCE_LABEL,
  KIND_LABEL,
} from '@/features/cotizaciones/constants'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { SoldVehicleInfo } from '@/features/cotizaciones/queries/sold-vehicles'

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
  soldElsewhere,
  visitedAt,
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
  /**
   * La venta que cerró este vehículo, cuando la cerró OTRA cotización. Sólo
   * informa: esta preventa se queda como está.
   */
  soldElsewhere?: SoldVehicleInfo | null | undefined
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  onOpen: () => void
}) {
  const isFinal = quote.kind === 'final'
  const titleText = quote.title ?? quote.vehicle?.name
  const visited = visitedAt != null

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`
        card
        @container
        flex
        w-full
        flex-col
        gap-4
        p-4
        text-left
        transition-colors
        hover:border-(--color-copper)
        hover:bg-(--color-surface-2)
        ${visitedCardClass(visited)}
      `}
      style={{ borderLeft: STATUS_BORDER[status] }}
    >
      {/* Información principal */}
      <div className="flex min-w-0 items-start gap-3">
        <StatusSemaphore status={status} reportsCount={quote.reports_count} />

        {quote.vehicle?.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={quote.vehicle.image_url}
            alt=""
            className="h-12 w-16 shrink-0 rounded object-cover"
          />
        ) : (
          <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded bg-(--color-surface-2)">
            <Car size={18} className="text-(--color-ink-faint)" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1">
              {titleText ? (
                <span
                  className={`block leading-snug font-semibold ${visited ? 'line-clamp-2 inline-flex items-baseline gap-1.5' : 'line-clamp-2'} ${visitedTitleClass(visited)}`}
                >
                  {visited && <VisitedDot />}
                  {titleText}
                </span>
              ) : (
                <span className="block text-sm text-(--color-ink-faint) italic">
                  Sin título
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {visitedAt != null && <VisitedBadge at={visitedAt} />}
              {/* Preventa vs. venta cerrada: es la distinción que más pesa al
                  mirar el listado, y hasta ahora sólo se veía abriendo el
                  detalle.

                  Se pinta con las variables del tema y no con una clase
                  `badge-*`: `badge-pine`/`badge-copper`/`badge-rust` se usan en
                  varios sitios del repo pero NO están definidas en
                  `globals.css`, así que hoy no cambian nada. Inventar otra
                  clase muerta dejaría los dos badges idénticos. */}
              <span
                className={
                  isFinal
                    ? 'badge border-(--color-pine)/40 bg-(--color-pine-soft) text-(--color-pine) text-[11px]'
                    : 'badge text-[11px]'
                }
              >
                {KIND_LABEL[quote.kind] ?? quote.kind}
              </span>

              <span
                className={`text-[11px] ${
                  IMPORT_SOURCE_BADGE[quote.import_source] ?? 'badge'
                }`}
              >
                {IMPORT_SOURCE_LABEL[quote.import_source] ??
                  quote.import_source}
              </span>
            </div>
          </div>

          {quote.lead && (
            <div className="mt-1 flex min-w-0 items-center gap-1 text-sm text-(--color-ink-soft)">
              <User2 size={13} className="shrink-0" />
              <span className="truncate">{quote.lead.full_name}</span>
            </div>
          )}

          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-(--color-ink-faint)">
            <span>{relativeTime(quote.created_at)}</span>

            {siblingCount != null && siblingCount > 1 && (
              <span className="flex items-center gap-1 text-(--color-ink-soft)">
                <Layers size={11} />
                {siblingCount} cotizaciones
              </span>
            )}
          </p>
        </div>
      </div>

      {soldElsewhere && (
        <p className="flex items-center gap-1.5 rounded-md bg-(--color-pine-soft) px-2 py-1 text-xs text-(--color-pine)">
          <BadgeCheck size={12} className="shrink-0" />
          Este vehículo ya se vendió {relativeTime(soldElsewhere.soldAt)}
        </p>
      )}

      {/* Separador visual */}
      <div className="h-px bg-(--color-border)" />

      {/* Precio + metadata */}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          {exchangeMode === 'official' ? (
            <>
              <p className="mb-0.5 text-[10px] leading-none tracking-wider text-(--color-ink-faint) uppercase">
                Oficial
              </p>

              <p className="text-lg font-semibold tabular-nums">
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

              <p className="text-lg font-semibold tabular-nums">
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
                size={12}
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
