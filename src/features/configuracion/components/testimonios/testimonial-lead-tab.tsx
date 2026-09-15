'use client'

import { useEffect, useState } from 'react'
import { Loader2, UserRound, X } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { cn } from '@/lib/utils'
import { searchLeads } from '@/features/leads/actions'

export interface TestimonialLeadValue {
  id: string
  name: string
}

/**
 * Pestaña "Lead" del drawer de testimonios: buscador + lista paginada sobre
 * `searchLeads()` (`leads_safe`, misma fuente que `LeadCombobox`), en vez de
 * un combobox — acá hay espacio para mostrar la lista completa en vez de un
 * popover. Vincular un lead es opcional y no toca `client_name`: son dos
 * campos independientes (ver `testimonial-form-drawer.tsx`), así que elegir
 * o quitar un lead nunca pisa el nombre escrito a mano.
 */
export function TestimonialLeadTab({
  value,
  onChange,
}: {
  value: TestimonialLeadValue | null
  onChange: (v: TestimonialLeadValue | null) => void
}) {
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<{ id: string; full_name: string }[]>([])
  const [offset, setOffset] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    let active = true
    searchLeads(query, 0).then((res) => {
      if (!active) {
        return
      }
      setRows(res.leads)
      setOffset(res.leads.length)
      setHasMore(res.hasMore)
      setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [query])

  async function loadMore() {
    setLoadingMore(true)
    const res = await searchLeads(query, offset)
    setRows((prev) => [...prev, ...res.leads])
    setOffset((o) => o + res.leads.length)
    setHasMore(res.hasMore)
    setLoadingMore(false)
  }

  return (
    <div className="space-y-3">
      <p className="m-0 text-xs text-(--color-ink-faint)">
        Opcional: vincula este testimonio a un lead del CRM. El nombre que se
        publica sigue siendo el del campo «Cliente», no el del lead.
      </p>

      <ListSearch
        value={query}
        onChange={setQuery}
        placeholder="Buscar lead…"
      />

      {value && (
        <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm dark:border-green-800 dark:bg-green-900/20">
          <UserRound
            size={14}
            className="shrink-0 text-green-700 dark:text-green-400"
          />
          <span className="min-w-0 flex-1 truncate font-medium text-green-800 dark:text-green-300">
            {value.name}
          </span>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="shrink-0 rounded-full p-1 text-green-700 hover:bg-green-100 dark:text-green-400 dark:hover:bg-green-900/40"
            aria-label="Quitar lead"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {!loaded ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
          <Loader2 size={15} className="animate-spin" /> Cargando…
        </div>
      ) : rows.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm text-(--color-ink-faint)">
          {query ? 'Sin coincidencias.' : 'No hay leads.'}
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((lead) => {
            const active = value?.id === lead.id
            return (
              <button
                key={lead.id}
                type="button"
                onClick={() =>
                  onChange(
                    active ? null : { id: lead.id, name: lead.full_name },
                  )
                }
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors',
                  active
                    ? 'border-(--color-copper) bg-(--color-copper)/5 ring-1 ring-(--color-copper)'
                    : 'border-(--color-line) hover:border-(--color-copper)/50 hover:bg-(--color-surface-2)',
                )}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-(--color-ink-faint)">
                  <UserRound size={15} />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {lead.full_name}
                </span>
                {active && (
                  <span className="shrink-0 rounded-full bg-(--color-copper)/15 px-2 py-0.5 text-[11px] font-medium text-(--color-copper)">
                    Elegido
                  </span>
                )}
              </button>
            )
          })}
          {hasMore && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="btn btn-ghost btn-sm w-full justify-center"
            >
              {loadingMore && <Loader2 size={14} className="animate-spin" />}
              Cargar más
            </button>
          )}
        </div>
      )}
    </div>
  )
}
