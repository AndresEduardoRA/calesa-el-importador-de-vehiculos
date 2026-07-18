import Link from 'next/link'
import { FileText, Plus } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import type { QuoteHistoryRow } from '@/features/vehiculos/queries/vehicle-detail'

/** Tarjeta de historial de cotizaciones del vehículo (solo lectura). */
export function VehicleQuoteHistoryCard({
  quoteHistory,
  newQuoteHref,
}: {
  quoteHistory: QuoteHistoryRow[]
  newQuoteHref: string
}) {
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileText size={16} className="text-(--color-copper)" /> Cotizaciones
          {quoteHistory && quoteHistory.length > 0 && (
            <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
              {quoteHistory.length}
            </span>
          )}
        </h2>
        <Link href={newQuoteHref} className="btn btn-ghost btn-sm">
          <Plus size={13} /> Nueva
        </Link>
      </div>
      {quoteHistory && quoteHistory.length > 0 ? (
        <ul className="space-y-2">
          {quoteHistory.map((q) => {
            const cr = (
              Array.isArray(q.creator) ? q.creator[0] : q.creator
            ) as { full_name: string } | null
            return (
              <li
                key={q.id}
                className="flex items-center justify-between gap-3 rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {(q.title as string | null) ?? 'Sin título'}
                    {q.kind === 'final' && (
                      <span className="ml-1.5 badge badge-pine text-[10px]">
                        Final
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-(--color-ink-faint)">
                    {relativeTime(q.created_at as string)}
                    {cr?.full_name ? ` · ${cr.full_name}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-sm font-semibold">
                    {fmtUsd(q.computed_total_usd_blue as number)}
                  </p>
                  <p className="text-xs text-(--color-ink-soft)">
                    {fmtBob(q.computed_total_bob as number)}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Sin cotizaciones para este vehículo.
        </p>
      )}
    </Card>
  )
}
