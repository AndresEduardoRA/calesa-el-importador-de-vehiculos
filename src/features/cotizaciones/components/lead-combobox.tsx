'use client'

import { useState, useEffect, useRef } from 'react'
import { ChevronDown, Loader2, Search, UserRound, X } from 'lucide-react'
import {
  useLeadSearch,
  type Lead,
} from '@/features/cotizaciones/hooks/use-lead-search'

export function LeadCombobox({
  value,
  onChange,
}: {
  value: { id: string; name: string } | null
  onChange: (v: { id: string; name: string } | null) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const { query, setQuery, leads, loading, hasMore, onScroll, listRef } =
    useLeadSearch(open)

  // Close on outside click
  useEffect(() => {
    if (!open) {
      return
    }
    function handler(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  // Focus search when opened
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 15)
      return () => clearTimeout(t)
    }
    return undefined
  }, [open])

  function select(lead: Lead | null) {
    onChange(lead ? { id: lead.id, name: lead.full_name } : null)
    setOpen(false)
  }

  return (
    <div ref={rootRef} className="relative">
      {/* Trigger */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 w-full items-center gap-2 rounded-md border border-(--color-line) bg-(--color-surface) px-3 text-sm transition-colors hover:border-(--color-copper) focus:outline-none focus:ring-1 focus:ring-(--color-copper)/50"
      >
        <UserRound size={14} className="shrink-0 text-(--color-ink-faint)" />
        <span
          className={`flex-1 truncate text-left ${value ? '' : 'text-(--color-ink-faint)'}`}
        >
          {value ? value.name : 'Sin asignar'}
        </span>
        {value && (
          <span
            className="shrink-0 rounded p-0.5 transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust)"
            onClick={(e) => {
              e.stopPropagation()
              onChange(null)
            }}
          >
            <X size={12} />
          </span>
        )}
        <ChevronDown
          size={13}
          className={`shrink-0 text-(--color-ink-faint) transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-[220px] overflow-hidden rounded-md border border-(--color-line) bg-(--color-paper) shadow-lg">
          {/* Search input */}
          <div className="flex items-center gap-2 border-b border-(--color-line) px-3 py-2">
            <Search size={13} className="shrink-0 text-(--color-ink-faint)" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar lead…"
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-(--color-ink-faint)"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-(--color-ink-faint) hover:text-foreground"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Options list */}
          <div
            ref={listRef}
            onScroll={onScroll}
            className="max-h-60 overflow-y-auto overscroll-contain"
          >
            <button
              type="button"
              onClick={() => select(null)}
              className={`flex w-full items-center px-3 py-2 text-sm hover:bg-(--color-surface-2) ${
                !value
                  ? 'font-medium text-(--color-copper)'
                  : 'text-(--color-ink-soft)'
              }`}
            >
              Sin asignar
            </button>

            {leads.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => select(l)}
                className={`flex w-full items-center px-3 py-2 text-sm hover:bg-(--color-surface-2) ${
                  value?.id === l.id
                    ? 'bg-(--color-surface-2) font-medium text-(--color-copper)'
                    : ''
                }`}
              >
                {l.full_name}
              </button>
            ))}

            {loading && (
              <div className="flex items-center justify-center gap-2 px-3 py-2 text-xs text-(--color-ink-faint)">
                <Loader2 size={12} className="animate-spin" />
                Cargando…
              </div>
            )}

            {!loading && !hasMore && leads.length === 0 && (
              <p className="px-3 py-2 text-center text-xs text-(--color-ink-faint)">
                Sin resultados
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
