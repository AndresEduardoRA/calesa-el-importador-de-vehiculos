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
import {
  chinaAppraisalSections,
  dealerAppraisalSections,
  officeAppraisalSections,
} from '@/features/cotizaciones/lib/quote-appraisal'
import { chinaNominalTotalUsd } from '@/features/cotizaciones/china/lib/build-quote-china'
import type { AppraisalSection } from '@/features/share/lib/quote-appraisal'
import type { QuoteDetail } from '@/features/cotizaciones/types'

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
  show_bob?: boolean | null
  /** Sólo China (desglose) y Oficina (precio acordado − descuento); USA no los lee. */
  china_snapshot?: QuoteDetail['china_snapshot'] | undefined
  discount_usd?: number | null | undefined
  /** Sólo Compra dealer USA: el lado EE. UU. y la nacionalización. Hoy las dos
   * fuentes de este componente listan cotizaciones de UN vehículo y una compra
   * directa no tiene, así que no llegan; la rama existe para que, si llegan, se
   * vean con sus filas y no con las de subasta. */
  constants_snapshot?: QuoteDetail['constants_snapshot'] | undefined
  dealer_container?: number | null | undefined
  dealer_destination?: string | null | undefined
  fees_percent?: number | undefined
  computed_fees?: number | null | undefined
  transfer_percent?: number | undefined
  computed_transfer_usa?: number | null | undefined
  crane?: number | undefined
  transport?: number | undefined
  hybrid_export_cost?: number | undefined
  commission?: number | undefined
  documentation?: number | undefined
}

/**
 * Las filas del desglose según el origen. China, Oficina y Compra dealer USA
 * usan las MISMAS secciones que el Desglose del drawer
 * (`chinaAppraisalSections` / `officeAppraisalSections` /
 * `dealerAppraisalSections`): mismos conceptos y rótulos, sin un criterio
 * propio. USA conserva sus cinco filas de siempre.
 */
function breakdownSections(quote: QuoteMiniDetailQuote): AppraisalSection[] {
  if (quote.import_source === 'china') {
    return chinaAppraisalSections(quote.china_snapshot ?? null)
  }
  if (quote.import_source === 'office') {
    return officeAppraisalSections({
      fob_or_msrp: quote.fob_or_msrp ?? 0,
      discount_usd: quote.discount_usd ?? null,
    })
  }
  if (quote.import_source === 'dealer') {
    return dealerAppraisalSections({
      constants_snapshot: quote.constants_snapshot ?? null,
      dealer_container: quote.dealer_container ?? null,
      dealer_destination: quote.dealer_destination ?? null,
      auction: quote.auction ?? 0,
      fees_percent: quote.fees_percent ?? 0,
      computed_fees: quote.computed_fees ?? null,
      transfer_percent: quote.transfer_percent ?? 0,
      computed_transfer_usa: quote.computed_transfer_usa ?? null,
      crane: quote.crane ?? 0,
      transport: quote.transport ?? 0,
      hybrid_export_cost: quote.hybrid_export_cost ?? 0,
      commission: quote.commission ?? 0,
      documentation: quote.documentation ?? 0,
      computed_tax_total: quote.computed_tax_total,
      computed_policy: quote.computed_policy,
    })
  }
  return [
    {
      title: '',
      items: [
        { label: 'Remate / precio', value: quote.auction ?? 0 },
        { label: 'Valor tabla (FOB/MSRP)', value: quote.fob_or_msrp ?? 0 },
        { label: 'CIF', value: quote.computed_cif ?? 0 },
        { label: 'Impuestos', value: quote.computed_tax_total ?? 0 },
        { label: 'Póliza', value: quote.computed_policy ?? 0 },
      ],
    },
  ]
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
  const sections = breakdownSections(quote)
  const isOffice = quote.import_source === 'office'
  // China: el paralelo sale del snapshot y el oficial se deriva de él (como el
  // drawer). Oficina: un solo total, sin distinción oficial/paralelo.
  const isChina = quote.import_source === 'china'
  const cs = quote.china_snapshot ?? null
  const totalParallel = isChina
    ? typeof cs?.['total_usd'] === 'number'
      ? cs['total_usd']
      : quote.computed_total_usd_blue
    : quote.computed_total_usd_blue
  const totalOfficial = isChina
    ? chinaNominalTotalUsd(cs)
    : quote.computed_total_usd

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

      {sections.map((section) => (
        <div
          key={section.title}
          className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
        >
          {section.title && (
            <p className="mb-1 text-xs font-semibold text-(--color-ink-soft)">
              {section.title}
            </p>
          )}
          <div className="divide-y divide-(--color-line) text-sm">
            {section.items.map((r) => (
              <div
                key={r.label}
                className="flex items-center justify-between gap-2 py-1.5"
              >
                <span className="min-w-0">
                  {r.label}
                  {r.hint && (
                    <span className="ml-1.5 text-xs text-(--color-ink-faint)">
                      ({r.hint})
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {fmtUsd(r.value ?? 0, live)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="rounded-lg border border-(--color-copper)/30 bg-(--color-copper)/5 p-3 text-sm">
        {isOffice ? (
          <div className="flex items-center justify-between gap-2">
            <span>Total</span>
            <span className="font-semibold tabular-nums">
              {fmtUsd(quote.computed_total_usd ?? 0, live)}
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <span>Total (paralelo)</span>
              <span className="font-semibold tabular-nums">
                {fmtUsd(totalParallel ?? 0, live)}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span>Total (oficial)</span>
              <span className="font-semibold tabular-nums">
                {fmtUsd(totalOfficial ?? 0, live)}
              </span>
            </div>
          </>
        )}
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
        {quote.blue_dollar.toFixed(2)}
      </p>
    </div>
  )
}
