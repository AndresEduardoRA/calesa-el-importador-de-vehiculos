'use client'

import { FileText } from 'lucide-react'
import { SearchCombobox } from '@/components/ui/search-combobox'
import { OriginTag } from '@/components/ui/origin-tag'
import { fmtUsd } from '@/lib/utils'
import { dealerContainerLabel } from '@/features/cotizaciones/lib/quote-pairs'
import {
  searchQuotesForReference,
  type QuoteReferenceResult,
} from '@/features/cotizaciones/queries/quote-search.client'

export type QuoteReferencePick = { id: string; label: string } | null

/** «Título · 20 Tn»: la pareja dealer tiene dos cotizaciones con el mismo título y cliente. */
function referenceLabel(q: QuoteReferenceResult): string {
  const base = q.title ?? q.lead_name ?? 'Cotización'
  const container = dealerContainerLabel(q.dealer_container)
  return container ? `${base} · ${container}` : base
}

/**
 * Combobox de búsqueda de cotizaciones — solo para el picker de "referenciar"
 * del chat (ver `searchQuotesForReference`: busca por cliente/título, no por
 * vehículo). No hay ningún otro selector de cotización existente para
 * reusar — es la pieza más nueva de esta feature.
 */
export function QuoteReferenceCombobox({
  value,
  onChange,
}: {
  value: QuoteReferencePick
  onChange: (v: QuoteReferencePick) => void
}) {
  return (
    <SearchCombobox<QuoteReferenceResult, NonNullable<QuoteReferencePick>>
      value={value}
      onChange={onChange}
      minChars={0}
      onSearch={async (query) => {
        const res = await searchQuotesForReference(query)
        return { items: res.items, hasMore: res.hasMore }
      }}
      toValue={(q) => ({
        id: q.id,
        label: referenceLabel(q),
      })}
      renderItem={(q) => (
        <div className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{referenceLabel(q)}</p>
            {q.computed_total_usd != null && (
              <p className="text-xs text-(--color-ink-faint)">
                {fmtUsd(q.computed_total_usd)}
              </p>
            )}
          </div>
          <OriginTag source={q.import_source} />
        </div>
      )}
      getTriggerLabel={(v) => v.label}
      triggerIcon={
        <FileText size={14} className="shrink-0 text-(--color-ink-faint)" />
      }
      triggerPlaceholder="Elegir cotización…"
      drawerTitle="Elegir cotización"
      nullOptionLabel="Ninguna"
      searchPlaceholder="Buscar por cliente o título…"
      emptyLabel="Sin resultados"
    />
  )
}
