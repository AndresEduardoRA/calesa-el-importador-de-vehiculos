'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Loader2, Search, X } from 'lucide-react'

/**
 * Combobox de búsqueda genérico y agnóstico del dominio: recibe la función de
 * búsqueda, el mapeo ítem→valor, el renderer de ítem y los labels por props.
 *
 * Soporta debounce (280 ms), scroll infinito (cuando `onSearch` devuelve
 * `hasMore`), y un mínimo de caracteres (`minChars`). Los ítems y valores solo
 * requieren un `id: string` (para key y resaltado del seleccionado).
 */
export function SearchCombobox<
  T extends { id: string },
  V extends { id: string },
>({
  value,
  onChange,
  onSearch,
  minChars,
  toValue,
  renderItem,
  getTriggerLabel,
  triggerIcon,
  triggerPlaceholder,
  nullOptionLabel,
  searchPlaceholder,
  emptyLabel,
  minCharsLabel,
}: {
  value: V | null
  onChange: (v: V | null) => void
  onSearch: (
    query: string,
    offset: number,
  ) => Promise<{ items: T[]; hasMore: boolean }>
  minChars: number
  toValue: (item: T) => V
  renderItem: (item: T) => ReactNode
  getTriggerLabel: (value: V) => ReactNode
  triggerIcon: ReactNode
  triggerPlaceholder: string
  nullOptionLabel: string
  searchPlaceholder: string
  emptyLabel: string
  minCharsLabel?: string | undefined
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [items, setItems] = useState<T[]>([])
  const [offset, setOffset] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)

  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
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

  // Cierra query + resultados al cerrar, ajustado durante el render (evita el
  // set-state dentro de un efecto para un cambio de prop).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open) {
      setQuery('')
      setItems([])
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

  // Debounce query → debounced (280 ms)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 280)
    return () => clearTimeout(t)
  }, [query])

  const doLoad = useCallback(
    async (q: string, off: number, reset: boolean) => {
      const gen = ++genRef.current
      try {
        const res = await onSearch(q, off)
        if (gen !== genRef.current) {
          return
        }
        setItems((prev) => (reset ? res.items : [...prev, ...res.items]))
        setOffset(off + res.items.length)
        setHasMore(res.hasMore)
      } finally {
        if (gen === genRef.current) {
          setLoading(false)
        }
      }
    },
    [onSearch],
  )

  // Reset + reload al abrir o cambiar la búsqueda. El loading arranca durante
  // el render para no hacer setState sync en el efecto.
  const [prevDebounced, setPrevDebounced] = useState(debounced)
  if (open && (open !== prevOpen || debounced !== prevDebounced)) {
    if (debounced.length < minChars) {
      setItems([])
      setLoading(false)
    } else {
      setLoading(true)
    }
  }
  if (debounced !== prevDebounced) {
    setPrevDebounced(debounced)
  }

  useEffect(() => {
    if (open && debounced.length >= minChars) {
      doLoad(debounced, 0, true)
    }
  }, [open, debounced]) // eslint-disable-line react-hooks/exhaustive-deps

  // Infinite scroll — fires when user scrolls near the bottom of the list.
  function onScroll() {
    const el = listRef.current
    if (!el || loading || !hasMore) {
      return
    }
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 48) {
      setLoading(true)
      doLoad(debounced, offset, false)
    }
  }

  function select(item: T | null) {
    onChange(item ? toValue(item) : null)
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
        {triggerIcon}
        <span
          className={`flex-1 truncate text-left ${value ? '' : 'text-(--color-ink-faint)'}`}
        >
          {value ? getTriggerLabel(value) : triggerPlaceholder}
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
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-(--color-line) bg-(--color-paper) shadow-lg">
          {/* Search input */}
          <div className="flex items-center gap-2 border-b border-(--color-line) px-3 py-2">
            <Search size={13} className="shrink-0 text-(--color-ink-faint)" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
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
              {nullOptionLabel}
            </button>

            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => select(item)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-sm hover:bg-(--color-surface-2) ${
                  value?.id === item.id
                    ? 'bg-(--color-surface-2) font-medium text-(--color-copper)'
                    : ''
                }`}
              >
                {renderItem(item)}
              </button>
            ))}

            {loading && (
              <div className="flex items-center justify-center gap-2 px-3 py-2 text-xs text-(--color-ink-faint)">
                <Loader2 size={12} className="animate-spin" />
                Cargando…
              </div>
            )}

            {!loading &&
              !hasMore &&
              items.length === 0 &&
              query.length >= minChars && (
                <p className="px-3 py-2 text-center text-xs text-(--color-ink-faint)">
                  {emptyLabel}
                </p>
              )}

            {!loading && minCharsLabel && query.length < minChars && (
              <p className="px-3 py-2 text-center text-xs text-(--color-ink-faint)">
                {minCharsLabel}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
