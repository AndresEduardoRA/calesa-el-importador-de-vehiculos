'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Loader2, Search, X } from 'lucide-react'
import { Drawer } from './drawer'

/**
 * Selector de búsqueda genérico y agnóstico del dominio: el campo visible es
 * un botón y las opciones viven en un `Drawer`, con el mismo patrón de las
 * listas maestras del cotizador. Recibe la función de búsqueda, el mapeo
 * ítem→valor, el renderer de ítem y los labels por props.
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
  drawerTitle,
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
  ) => Promise<{ items: T[]; hasMore: boolean; nextOffset?: number }>
  minChars: number
  toValue: (item: T) => V
  renderItem: (item: T) => ReactNode
  getTriggerLabel: (value: V) => ReactNode
  triggerIcon: ReactNode
  triggerPlaceholder: string
  drawerTitle: string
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
  const [failed, setFailed] = useState(false)

  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const genRef = useRef(0)

  // Cierra query + resultados al cerrar, ajustado durante el render (evita el
  // set-state dentro de un efecto para un cambio de prop).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open) {
      setQuery('')
      setDebounced('')
      setItems([])
      setOffset(0)
      setHasMore(true)
      setLoading(false)
      setFailed(false)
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
        setOffset(res.nextOffset ?? off + res.items.length)
        setHasMore(res.hasMore)
        setFailed(false)
      } catch {
        if (gen !== genRef.current) {
          return
        }
        if (reset) {
          setItems([])
        }
        setHasMore(false)
        setFailed(true)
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
      setFailed(false)
    } else {
      setLoading(true)
      setFailed(false)
    }
  }
  if (debounced !== prevDebounced) {
    setPrevDebounced(debounced)
  }

  useEffect(() => {
    if (open && debounced.length >= minChars) {
      // La carga es asíncrona; el estado se actualiza cuando responde la
      // fuente. La regla no distingue esa frontera al seguir `doLoad`.
      // eslint-disable-next-line react-hooks/set-state-in-effect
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

  function loadMore() {
    if (loading || !hasMore) {
      return
    }
    setLoading(true)
    doLoad(debounced, offset, false)
  }

  function closeDrawer() {
    // Invalida cualquier respuesta en vuelo para que no repueble resultados
    // después de cerrar y antes de la próxima apertura.
    genRef.current += 1
    setOpen(false)
  }

  function select(item: T | null) {
    onChange(item ? toValue(item) : null)
    closeDrawer()
  }

  return (
    <>
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={`flex h-11 w-full items-center gap-2 rounded-md border border-(--color-line) bg-(--color-surface) px-3 text-sm transition-colors hover:border-(--color-copper) focus:outline-none focus:ring-1 focus:ring-(--color-copper)/50 ${value ? 'pr-16' : ''}`}
        >
          {triggerIcon}
          <span
            className={`flex-1 truncate text-left ${value ? '' : 'text-(--color-ink-faint)'}`}
          >
            {value ? getTriggerLabel(value) : triggerPlaceholder}
          </span>
          <ChevronRight
            size={13}
            className="shrink-0 text-(--color-ink-faint)"
          />
        </button>

        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute top-1/2 right-8 flex size-7 -translate-y-1/2 items-center justify-center rounded text-(--color-ink-faint) transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust-ink)"
            aria-label={`Quitar selección: ${nullOptionLabel}`}
          >
            <X size={13} />
          </button>
        )}
      </div>

      <Drawer open={open} onClose={closeDrawer} title={drawerTitle} size="md">
        <div className="flex h-full min-h-0 flex-col gap-3">
          <div className="flex h-11 shrink-0 items-center gap-2 rounded-md border border-(--color-line) bg-(--color-surface) px-3 focus-within:border-(--color-copper) focus-within:ring-1 focus-within:ring-(--color-copper)/50">
            <Search size={13} className="shrink-0 text-(--color-ink-faint)" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-(--color-ink-faint)"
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

          <div
            ref={listRef}
            onScroll={onScroll}
            className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1"
          >
            <button
              type="button"
              onClick={() => select(null)}
              className={`flex min-h-11 w-full items-center rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:border-(--color-copper) hover:bg-(--color-surface-2) ${
                !value
                  ? 'border-(--color-copper) bg-(--color-copper-soft) font-medium text-(--color-copper-ink)'
                  : 'border-(--color-line) text-(--color-ink-soft)'
              }`}
            >
              {nullOptionLabel}
            </button>

            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => select(item)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors hover:border-(--color-copper) hover:bg-(--color-surface-2) ${
                  value?.id === item.id
                    ? 'border-(--color-copper) bg-(--color-copper-soft) font-medium text-(--color-copper-ink)'
                    : 'border-(--color-line)'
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

            {!loading && debounced.length >= minChars && hasMore && (
              <button
                type="button"
                onClick={loadMore}
                className="btn btn-ghost h-11 w-full justify-center text-xs"
              >
                Cargar más
              </button>
            )}

            {!loading && failed && (
              <p
                role="alert"
                className="rounded-lg border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-3 py-3 text-center text-xs text-(--color-rust-ink)"
              >
                No se pudieron cargar las opciones.
              </p>
            )}

            {!loading &&
              !failed &&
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
      </Drawer>
    </>
  )
}
