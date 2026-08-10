'use client'

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { normalizeSearch } from '@/lib/utils'
import type { MultiFilterField } from '@/components/ui/filters/types'

/** Checkboxes multi-valor, con buscador y "ver más" para listas largas. */
export function MultiField({
  field,
  selected,
  onToggle,
}: {
  field: MultiFilterField
  selected: string[]
  onToggle: (value: string) => void
}) {
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)

  const matched = useMemo(() => {
    const nq = normalizeSearch(query.trim())
    if (!nq) {
      return field.options
    }
    return field.options.filter((o) => normalizeSearch(o.label).includes(nq))
  }, [field.options, query])

  const limit = field.collapseAfter
  const collapsed =
    limit != null && !expanded && !query && matched.length > limit
  const visible = collapsed ? matched.slice(0, limit) : matched

  return (
    <div className="space-y-2">
      {field.searchable && (
        <div className="relative">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Buscar ${field.label.toLowerCase()}…`}
            className="input py-1.5 pl-7 text-xs"
          />
        </div>
      )}

      {visible.length === 0 ? (
        <p className="text-xs text-(--color-ink-faint)">Sin coincidencias.</p>
      ) : (
        <ul className="space-y-1">
          {visible.map((o) => {
            const checked = selected.includes(o.value)
            return (
              <li key={o.value}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm transition hover:bg-(--color-surface-2)">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(o.value)}
                    className="h-3.5 w-3.5 shrink-0 accent-(--color-copper)"
                  />
                  {o.color && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: o.color }}
                    />
                  )}
                  <span className="min-w-0 truncate">{o.label}</span>
                </label>
              </li>
            )
          })}
        </ul>
      )}

      {limit != null && matched.length > limit && !query && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="px-1 text-xs font-medium text-(--color-copper) underline-offset-2 hover:underline"
        >
          {expanded ? 'Ver menos' : `Ver ${matched.length - limit} más`}
        </button>
      )}
    </div>
  )
}
