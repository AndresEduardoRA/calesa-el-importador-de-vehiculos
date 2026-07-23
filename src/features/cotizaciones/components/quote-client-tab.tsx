'use client'

import { useMemo, useState } from 'react'
import { Check, UserRound, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import type { SelectedLead } from '@/features/cotizaciones/types'
import type { LeadSafe } from '@/types/database'

const PAGE_SIZE = 8

/**
 * Tab de selección de cliente (compartido USA/China). Lista client-side sobre
 * los leads ya cargados por `getNewQuoteData`, con búsqueda (`ListSearch`) y
 * paginación (`SimplePagination`) — sin tocar la capa de datos.
 */
export function QuoteClientTab({
  leads,
  selectedLead,
  onSelect,
}: {
  leads: Pick<LeadSafe, 'id' | 'full_name'>[]
  selectedLead: SelectedLead
  onSelect: (lead: SelectedLead) => void
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return leads
    }
    return leads.filter((l) => (l.full_name ?? '').toLowerCase().includes(q))
  }, [leads, query])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageItems = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    (safePage - 1) * PAGE_SIZE + PAGE_SIZE,
  )

  return (
    <div className="space-y-3">
      {selectedLead && (
        <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm dark:border-green-800 dark:bg-green-900/20">
          <UserRound
            size={14}
            className="shrink-0 text-green-700 dark:text-green-400"
          />
          <span className="min-w-0 flex-1 truncate font-medium text-green-800 dark:text-green-300">
            {selectedLead.name}
          </span>
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="shrink-0 rounded-full p-1 text-green-700 hover:bg-green-100 dark:text-green-400 dark:hover:bg-green-900/40"
            aria-label="Quitar cliente"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <ListSearch
        value={query}
        onChange={(v) => {
          setQuery(v)
          setPage(1)
        }}
        placeholder="Buscar cliente…"
      />

      {pageItems.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm text-(--color-ink-faint)">
          {query ? 'Sin coincidencias.' : 'No hay clientes.'}
        </p>
      ) : (
        <ul className="space-y-1">
          {pageItems.map((lead) => {
            const active = selectedLead?.id === lead.id
            return (
              <li key={lead.id}>
                <button
                  type="button"
                  onClick={() =>
                    onSelect({ id: lead.id, name: lead.full_name ?? '' })
                  }
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                    active
                      ? 'border-(--color-copper) bg-(--color-copper)/10'
                      : 'border-(--color-line) hover:border-(--color-copper)/60 hover:bg-(--color-surface-2)',
                  )}
                >
                  <UserRound
                    size={14}
                    className="shrink-0 text-(--color-ink-faint)"
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {lead.full_name ?? '—'}
                  </span>
                  {active && (
                    <Check
                      size={14}
                      className="shrink-0 text-(--color-copper)"
                    />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <SimplePagination
        page={safePage}
        totalPages={totalPages}
        onChange={setPage}
      />
    </div>
  )
}
