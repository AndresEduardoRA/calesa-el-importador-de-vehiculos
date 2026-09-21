'use client'

import { User2 } from 'lucide-react'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import {
  IMPORT_SOURCE_BADGE,
  IMPORT_SOURCE_LABEL,
  KIND_LABEL,
  STATUS_CLASS,
  STATUS_LABEL,
} from '@/features/cotizaciones/constants'

/**
 * Los campos que necesita el mini-desglose. Se declara estructuralmente porque
 * lo alimentan dos fuentes distintas: `VehicleQuoteHistoryItem` (historial del
 * vehículo dentro del drawer de cotización) y `QuoteWithLinks` (tab de
 * cotizaciones del vehículo).
 */
export interface QuoteMiniDetailQuote {
  title: string | null
  status: string
  kind: string
  import_source: string | null
  created_at: string
  creator?: { full_name?: string | null } | null
  lead?: { full_name?: string | null } | null
  auction: number | null
  fob_or_msrp: number | null
  computed_cif: number | null
  computed_tax_total: number | null
  computed_policy: number | null
  computed_total_usd: number | null
  computed_total_usd_blue: number | null
  computed_total_bob: number | null
  official_dollar: number
  blue_dollar: number
  customs_dollar: number
  show_bob?: boolean | null
}

/**
 * Mini-desglose de una cotización, para compararla con la que se está viendo
 * sin abrir un segundo drawer. Es el "detalle" de los maestro-detalle
 * (`QuoteMasterDetail`) del historial del vehículo y de la tab de cotizaciones.
 */
export function QuoteMiniDetail({
  quote,
  live,
}: {
  quote: QuoteMiniDetailQuote
  live: boolean
}) {
  const rows: { label: string; value: number | null }[] = [
    { label: 'Remate / precio', value: quote.auction },
    { label: 'Valor tabla (FOB/MSRP)', value: quote.fob_or_msrp },
    { label: 'CIF', value: quote.computed_cif },
    { label: 'Impuestos', value: quote.computed_tax_total },
    { label: 'Póliza', value: quote.computed_policy },
  ]

  return (
    <div className="space-y-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{quote.title ?? 'Sin título'}</h3>
          <span
            className={`badge text-[10px] ${STATUS_CLASS[quote.status] ?? 'badge'}`}
          >
            {STATUS_LABEL[quote.status] ?? quote.status}
          </span>
          <span
            className={`text-[10px] ${
              IMPORT_SOURCE_BADGE[quote.import_source ?? ''] ?? 'badge'
            }`}
          >
            {IMPORT_SOURCE_LABEL[quote.import_source ?? ''] ??
              quote.import_source}
          </span>
        </div>
        <p className="mt-1 text-xs text-(--color-ink-faint)">
          {KIND_LABEL[quote.kind] ?? quote.kind} ·{' '}
          {relativeTime(quote.created_at)}
          {quote.creator?.full_name ? ` · ${quote.creator.full_name}` : ''}
        </p>
        {quote.lead?.full_name && (
          <p className="mt-1 flex items-center gap-1 text-xs text-(--color-ink-soft)">
            <User2 size={12} /> {quote.lead.full_name}
          </p>
        )}
      </div>

      <div className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
        <div className="divide-y divide-(--color-line) text-sm">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between gap-2 py-1.5"
            >
              <span>{r.label}</span>
              <span className="font-medium tabular-nums">
                {fmtUsd(r.value ?? 0, live)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-(--color-copper)/30 bg-(--color-copper)/5 p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span>Total (paralelo)</span>
          <span className="font-semibold tabular-nums">
            {fmtUsd(quote.computed_total_usd_blue ?? 0, live)}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span>Total (oficial)</span>
          <span className="font-semibold tabular-nums">
            {fmtUsd(quote.computed_total_usd ?? 0, live)}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span>Total (aduanero)</span>
          <span className="font-semibold tabular-nums">
            {fmtUsd(
              quote.import_source === 'office'
                ? (quote.computed_total_usd ?? 0)
                : quote.customs_dollar > 0
                  ? (quote.computed_total_bob ?? 0) / quote.customs_dollar
                  : 0,
              live,
            )}
          </span>
        </div>
        {quote.show_bob !== false && (
          <div className="mt-1 flex items-center justify-between gap-2">
            <span>Total en bolivianos</span>
            <span className="font-semibold tabular-nums">
              {fmtBob(quote.computed_total_bob ?? 0, live)}
            </span>
          </div>
        )}
      </div>

      <p className="text-xs text-(--color-ink-faint)">
        Dólar oficial {quote.official_dollar.toFixed(2)} · paralelo{' '}
        {quote.blue_dollar.toFixed(2)} · aduanero{' '}
        {quote.customs_dollar.toFixed(2)}
      </p>
    </div>
  )
}
