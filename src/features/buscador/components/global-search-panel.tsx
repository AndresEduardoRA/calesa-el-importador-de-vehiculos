'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { normalizeSearchTerm } from '@/features/buscador/lib/search-term'
import { searchGlobal } from '@/features/buscador/actions'
import { promoteExactMatch } from '@/features/buscador/lib/promote-exact-match'
import { flattenNavigableRows } from '@/features/buscador/lib/flatten-navigable-rows'
import { GlobalSearchSimulatingBanner } from '@/features/buscador/components/global-search-simulating-banner'
import { GlobalSearchResultsList } from '@/features/buscador/components/global-search-results-list'
import type { GlobalSearchResult } from '@/features/buscador/types'

const DEBOUNCE_MS = 250

/**
 * No se importa `EMPTY_GLOBAL_SEARCH` de `queries/global-search.ts`: ese
 * módulo es `'server-only'` y no se puede importar desde un client component.
 * Es un literal de cinco líneas — duplicarlo acá es correcto, no evitable.
 */
const EMPTY_RESULT: GlobalSearchResult = {
  searched: false,
  leads: { items: [], failed: false },
  vehicles: { items: [], failed: false },
  catalogChina: { items: [], failed: false },
  catalogOffice: { items: [], failed: false },
  catalogDealer: { items: [], failed: false },
}

export function GlobalSearchPanel({
  open,
  onClose,
  simulating,
  perspectiveLabel,
}: {
  open: boolean
  onClose: () => void
  simulating: boolean
  perspectiveLabel: string
}) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const generationRef = useRef(0)

  const [query, setQuery] = useState('')
  const [result, setResult] = useState<GlobalSearchResult>(EMPTY_RESULT)
  const [isSearching, setIsSearching] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  // Reset al abrir: un panel que reabre con el término y los resultados de la
  // vez anterior ya no corresponde a lo que se ve. Ajustado durante el
  // render, no en un efecto — mismo patrón que "cerrar al cambiar de ruta" de
  // `topbar-app.tsx`.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setQuery('')
      setResult(EMPTY_RESULT)
      setActiveIndex(0)
    }
  }

  // Autofocus al abrir: `Modal` no lo hace por su cuenta (a diferencia de
  // `Drawer`, que sí enfoca su panel).
  useEffect(() => {
    if (!open) {
      return undefined
    }
    const t = setTimeout(() => inputRef.current?.focus(), 0)
    return () => clearTimeout(t)
  }, [open])

  // Debounce + descarte de respuestas viejas por generación. Next encola las
  // server actions concurrentes de una misma página, pero eso no cancela una
  // que ya está en curso del lado del servidor — sin el descarte, la
  // respuesta de "toy" podría resolver después que la de "toyota" y pisarla
  // (ver docstring de `actions.ts#searchGlobal`).
  useEffect(() => {
    if (normalizeSearchTerm(query) == null) {
      // Sin viaje a la base por debajo del piso — ni la búsqueda anterior
      // debe seguir mostrándose (eso lo resuelve `displayResult` más abajo,
      // derivado, no una segunda escritura de estado acá: escribir en
      // `result` un valor que sólo depende de `query` sería mirror-de-props
      // dentro de un efecto).
      return undefined
    }

    const gen = ++generationRef.current
    // `setIsSearching(true)` vive DENTRO del callback del timeout (no antes,
    // suelto en el cuerpo del efecto) a propósito: el spinner marca una
    // petición en vuelo, no el timer de debounce esperando — y así el
    // setState queda dentro de un callback async, el mismo criterio que ya
    // usa el `.then()` de abajo.
    const t = setTimeout(() => {
      setIsSearching(true)
      void searchGlobal(query).then((res) => {
        if (gen === generationRef.current) {
          setResult(res)
          setIsSearching(false)
        }
      })
    }, DEBOUNCE_MS)

    return () => clearTimeout(t)
  }, [query])

  const normalized = normalizeSearchTerm(query)
  // `result` puede tener la respuesta de una búsqueda válida anterior aunque
  // `query` ya haya bajado del piso de caracteres (el usuario borró texto) —
  // se deriva acá en vez de limpiar el estado desde el efecto de arriba.
  const displayResult = normalized == null ? EMPTY_RESULT : result
  const showSpinner = normalized != null && isSearching
  const promoted =
    normalized != null ? promoteExactMatch(displayResult, normalized) : null
  const flatRows = flattenNavigableRows(displayResult, promoted)

  // Reset del índice activo cuando cambia el conjunto de filas visibles —
  // durante el render, mismo patrón que arriba.
  const flatKey = flatRows.map((r) => r.rowId).join('|')
  const [prevFlatKey, setPrevFlatKey] = useState(flatKey)
  if (flatKey !== prevFlatKey) {
    setPrevFlatKey(flatKey)
    setActiveIndex(0)
  }

  const activeRowId = flatRows[activeIndex]?.rowId ?? null

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, flatRows.length - 1))
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const row = flatRows[activeIndex]
      if (row) {
        router.push(row.href)
        onClose()
      }
    }
    // Escape no se maneja acá: lo resuelve `Modal`, que ya sabe si es el tope
    // de la pila de modales (`Drawer.hasOpenModal()`).
  }

  // Anuncia sin cantar cantidad — nunca un número (es la fuga por existencia:
  // decir cuántos hay revela resultados que el que busca no puede ver).
  const liveMessage =
    normalized == null || showSpinner
      ? ''
      : flatRows.length > 0
        ? 'Resultados disponibles.'
        : 'Sin resultados.'

  return (
    <Modal open={open} onClose={onClose} title="Buscar" noPadding size="lg">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscar"
        className="flex min-h-0 flex-1 flex-col"
      >
        <GlobalSearchSimulatingBanner
          simulating={simulating}
          label={perspectiveLabel}
        />

        <div className="flex items-center gap-2 border-b border-(--color-line) px-4 py-3">
          <Search size={16} className="shrink-0 text-(--color-ink-faint)" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="global-search-listbox"
            aria-activedescendant={activeRowId ?? undefined}
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Buscar…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-(--color-ink-faint)"
          />
          {showSpinner && (
            <Loader2
              size={14}
              className="shrink-0 animate-spin text-(--color-ink-faint)"
            />
          )}
        </div>

        <span aria-live="polite" className="sr-only">
          {liveMessage}
        </span>

        <div
          id="global-search-listbox"
          role="listbox"
          className="min-h-0 flex-1 overflow-y-auto p-2"
        >
          <GlobalSearchResultsList
            query={query}
            normalized={normalized}
            result={displayResult}
            promoted={promoted}
            activeRowId={activeRowId}
            onNavigate={onClose}
          />
        </div>
      </div>
    </Modal>
  )
}
