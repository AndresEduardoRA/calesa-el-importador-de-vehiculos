'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { ChevronDown, Loader2, Search, Car, X } from 'lucide-react'
import { searchVehicles } from '@/features/cotizaciones/usa/actions/search'

export type VehiclePick = { id: string; name: string; lot: string } | null

export function VehicleCombobox({
  value,
  onChange,
  placeholder = 'Sin vehículo',
}: {
  value: VehiclePick
  onChange: (v: VehiclePick) => void
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [results, setResults] = useState<
    { id: string; name: string; lot: string; image_url: string | null }[]
  >([])
  const [loading, setLoading] = useState(false)

  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const genRef = useRef(0)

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

  // Cierra query/resultados al cerrar, ajustado durante el render (evita el
  // set-state dentro de un efecto para un cambio de prop).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open) {
      setQuery('')
      setResults([])
    }
  }

  // Focus input when opened
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 15)
      return () => clearTimeout(t)
    }
    return undefined
  }, [open])

  // Debounce
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 280)
    return () => clearTimeout(t)
  }, [query])

  const doSearch = useCallback(async (q: string) => {
    const gen = ++genRef.current
    try {
      const res = await searchVehicles(q)
      if (gen !== genRef.current) {
        return
      }
      setResults(res.vehicles as typeof results)
    } finally {
      if (gen === genRef.current) {
        setLoading(false)
      }
    }
  }, [])

  // El loading arranca durante el render (arriba/abajo) para no hacer
  // setState sync en el efecto; el efecto sólo dispara la búsqueda async.
  const [prevDebounced, setPrevDebounced] = useState(debounced)
  if (open && (open !== prevOpen || debounced !== prevDebounced)) {
    if (debounced.length < 2) {
      setResults([])
      setLoading(false)
    } else {
      setLoading(true)
    }
  }
  if (debounced !== prevDebounced) {
    setPrevDebounced(debounced)
  }

  useEffect(() => {
    if (open && debounced.length >= 2) {
      doSearch(debounced)
    }
  }, [open, debounced]) // eslint-disable-line react-hooks/exhaustive-deps

  function select(v: (typeof results)[0] | null) {
    onChange(v ? { id: v.id, name: v.name, lot: v.lot } : null)
    setOpen(false)
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 w-full items-center gap-2 rounded-md border border-(--color-line) bg-(--color-surface) px-3 text-sm transition-colors hover:border-(--color-copper) focus:outline-none"
      >
        <Car size={14} className="shrink-0 text-(--color-ink-faint)" />
        <span
          className={`flex-1 truncate text-left ${value ? '' : 'text-(--color-ink-faint)'}`}
        >
          {value ? `${value.name} · ${value.lot}` : placeholder}
        </span>
        {value && (
          <span
            className="shrink-0 rounded p-0.5 hover:bg-(--color-rust)/10 hover:text-(--color-rust)"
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

      {open && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-(--color-line) bg-(--color-paper) shadow-lg">
          <div className="flex items-center gap-2 border-b border-(--color-line) px-3 py-2">
            <Search size={13} className="shrink-0 text-(--color-ink-faint)" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar vehículo por nombre o lote…"
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-(--color-ink-faint)"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-(--color-ink-faint)"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto">
            <button
              type="button"
              onClick={() => select(null)}
              className={`flex w-full items-center px-3 py-2 text-sm hover:bg-(--color-surface-2) ${!value ? 'font-medium text-(--color-copper)' : 'text-(--color-ink-soft)'}`}
            >
              Sin vehículo
            </button>

            {loading && (
              <div className="flex items-center justify-center gap-2 px-3 py-2 text-xs text-(--color-ink-faint)">
                <Loader2 size={12} className="animate-spin" /> Buscando…
              </div>
            )}

            {!loading && results.length === 0 && query.length >= 2 && (
              <p className="px-3 py-2 text-center text-xs text-(--color-ink-faint)">
                Sin resultados
              </p>
            )}

            {!loading && query.length < 2 && (
              <p className="px-3 py-2 text-center text-xs text-(--color-ink-faint)">
                Escribe al menos 2 caracteres
              </p>
            )}

            {results.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => select(v)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-sm hover:bg-(--color-surface-2) ${value?.id === v.id ? 'bg-(--color-surface-2) font-medium text-(--color-copper)' : ''}`}
              >
                {v.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={v.image_url}
                    alt=""
                    className="h-8 w-12 shrink-0 rounded object-cover"
                  />
                ) : (
                  <div className="h-8 w-12 shrink-0 rounded bg-(--color-surface-2)" />
                )}
                <div className="min-w-0 text-left">
                  <p className="truncate text-sm">{v.name}</p>
                  <p className="text-xs text-(--color-ink-faint)">
                    Lote {v.lot}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
