'use client'

import { relativeTime } from '@/lib/utils'
import { KIND_LABEL } from '@/features/cotizaciones/constants'
import { isDeliveredQuoteEntry } from '@/features/cotizaciones/usa/utils/vehicle-quote-status'
import type { VehicleQuoteLinkHistoryItem } from '@/features/cotizaciones/queries/vehicle-quote-link-history.client'

/**
 * Historial compacto del vehículo vinculado: toda cotización visible por RLS
 * (preventa o final, de cualquier asesor), no solo la entregada — que sigue
 * teniendo su propio aviso destacado arriba de esta lista. Cada fila abre la
 * misma vista previa que ese aviso, sin perder lo cargado en el wizard.
 */
export function VehicleQuoteHistoryList({
  items,
  onSelect,
}: {
  items: VehicleQuoteLinkHistoryItem[]
  onSelect: (quoteId: string) => void
}) {
  return (
    <div className="rounded-md border border-(--color-line) bg-(--color-surface-2) p-2">
      <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wide text-(--color-ink-faint)">
        Historial de cotizaciones ({items.length})
      </p>
      <div className="space-y-1">
        {items.map((item) => {
          const delivered = isDeliveredQuoteEntry(item)
          const badgeClass = delivered
            ? 'badge badge-pine'
            : item.status === 'invalid'
              ? 'badge badge-rust'
              : 'badge'
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-(--color-surface)"
            >
              <span className="min-w-0 truncate text-(--color-ink-soft)">
                {relativeTime(item.created_at)}
                {item.creator?.full_name ? ` · ${item.creator.full_name}` : ''}
              </span>
              <span className={`shrink-0 ${badgeClass}`}>
                {delivered ? 'Entregada' : (KIND_LABEL[item.kind] ?? item.kind)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
