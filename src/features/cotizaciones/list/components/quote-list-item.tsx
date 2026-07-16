'use client'

import { Car, User2 } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { QuoteDownloadButton } from '@/features/share/components/quote-download-button'
import type { QuoteExportData } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import { buildQuoteExportData } from '@/features/cotizaciones/usa/components/quote/client-quote-export'
import { useLive } from '@/features/live/components/live-provider'
import { STATUS_LABEL } from '@/features/cotizaciones/constants'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'

// Re-export para consumidores existentes (incluye `share/`) que importan el
// tipo desde este módulo. La definición vive en `@/features/cotizaciones/types`.
export type { QuoteWithLinks }

/** Convierte un QuoteWithLinks al formato que necesita QuoteExportCard. */
export function buildExportData(
  quote: QuoteWithLinks,
  exchangeMode?: 'official' | 'blue' | 'both',
  advisorName?: string | null,
): QuoteExportData {
  const snap = quote.constants_snapshot
  const vehicleType =
    typeof snap?.['vehicle_type'] === 'string'
      ? snap['vehicle_type']
      : undefined

  return buildQuoteExportData({
    quoteId: quote.id,
    date: new Date(quote.created_at).toLocaleDateString('es-BO', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    vehicleType,
    kind: quote.kind,
    title: (quote.title ?? quote.vehicle?.name)?.toUpperCase() ?? '‎',
    asesor:
      advisorName ?? quote.creator?.full_name ?? quote.creator?.handle ?? '—',
    auction: quote.auction,
    transfer_percent: quote.transfer_percent,
    crane: quote.crane,
    hybrid_export_cost: quote.hybrid_export_cost,
    transport: quote.transport,
    commission: quote.commission,
    documentation: quote.documentation,
    special_usa_account_enabled: quote.special_usa_account_enabled,
    special_usa_account: quote.special_usa_account ?? 0,
    blue_dollar: quote.blue_dollar,
    official_dollar: quote.official_dollar,
    computed_fees: quote.computed_fees ?? 0,
    computed_transfer_usa: quote.computed_transfer_usa ?? 0,
    computed_policy: quote.computed_policy ?? 0,
    computed_tax_ga: quote.computed_tax_ga ?? 0,
    computed_tax_ice: quote.computed_tax_ice ?? 0,
    computed_tax_iva: quote.computed_tax_iva ?? 0,
    computed_total_usd_blue: quote.computed_total_usd_blue ?? 0,
    computed_total_bob: quote.computed_total_bob ?? 0,
    computed_total_usd: quote.computed_total_usd ?? 0,
    computed_total_unified: quote.computed_total_unified ?? 0,
    exchangeMode: exchangeMode ?? quote.exchange_mode ?? 'both',
    showBob: quote.show_bob,
    garantiaValue: quote.participation_guarantee ?? 0,
    showParticipationGuarantee: quote.show_participation_guarantee ?? true,
  })
}

/**
 * Semáforo de estado: invalid → rojo, reportes pendientes (reports_count > 0
 * y no invalid) → amarillo, resto → verde. Las luces inactivas quedan atenuadas.
 */
export function StatusSemaphore({
  status,
  reportsCount,
}: {
  status: string
  reportsCount?: number | null
}) {
  const active =
    status === 'invalid' ? 'red' : (reportsCount ?? 0) > 0 ? 'yellow' : 'green'
  const dot = (key: 'red' | 'yellow' | 'green', color: string) => (
    <span
      key={key}
      className="h-2.5 w-2.5 rounded-full transition-opacity"
      style={{ background: color, opacity: active === key ? 1 : 0.2 }}
    />
  )
  return (
    <div
      className="flex flex-col items-center gap-1"
      title={STATUS_LABEL[status] ?? status}
      aria-label={`Estado: ${STATUS_LABEL[status] ?? status}`}
    >
      {dot('green', 'var(--color-pine)')}
      {dot('yellow', 'var(--color-amber)')}
      {dot('red', 'var(--color-rust)')}
    </div>
  )
}

export function QuoteListItem({
  quote,
  exchangeMode,
}: {
  quote: QuoteWithLinks
  exchangeMode?: 'official' | 'blue' | 'both'
}) {
  const mode = quote.exchange_mode ?? exchangeMode ?? 'both'
  const live = useLive()
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          <StatusSemaphore
            status={quote.status}
            reportsCount={quote.reports_count}
          />
          {(quote.title ?? quote.vehicle?.name) ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <Car size={14} className="shrink-0 text-(--color-ink-faint)" />
              <span className="truncate font-semibold">
                {quote.title ?? quote.vehicle!.name}
              </span>
              {quote.vehicle?.year && (
                <span className="badge shrink-0">{quote.vehicle.year}</span>
              )}
            </div>
          ) : (
            <span className="text-sm text-(--color-ink-faint) italic">
              Sin título
            </span>
          )}
          {quote.lead && (
            <div className="flex items-center gap-1 text-sm text-(--color-ink-soft)">
              <User2 size={13} className="shrink-0" />
              <span className="truncate">{quote.lead.full_name}</span>
            </div>
          )}
        </div>
        <p className="mt-1 text-xs text-(--color-ink-faint)">
          {relativeTime(quote.created_at)}
        </p>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <div className="text-right">
          {mode === 'official' ? (
            <>
              <p className="text-[10px] leading-none uppercase tracking-wider text-(--color-ink-faint)">
                Oficial
              </p>
              <p className="text-sm font-semibold tabular-nums">
                {fmtUsd(quote.computed_total_usd)}
              </p>
            </>
          ) : (
            <>
              {mode === 'blue' && (
                <p className="text-[10px] leading-none uppercase tracking-wider text-(--color-ink-faint)">
                  Paralelo
                </p>
              )}
              <p className="text-sm font-semibold tabular-nums">
                {fmtUsd(quote.computed_total_usd_blue)}
              </p>
            </>
          )}
          {mode === 'both' && (
            <p className="text-xs text-(--color-ink-soft) tabular-nums">
              {fmtBob(quote.computed_total_bob)}
            </p>
          )}
        </div>
        <QuoteDownloadButton
          data={{ ...buildExportData(quote, exchangeMode), hideCurrency: live }}
        />
      </div>
    </Card>
  )
}
