'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { searchLeads } from '@/features/cotizaciones/usa/actions/search'

export type Lead = { id: string; full_name: string }

/**
 * Orquesta la búsqueda de leads del combobox: debounce (280 ms), scroll
 * infinito y guardia de generación contra respuestas obsoletas. La presentación
 * (trigger + dropdown) vive en `LeadCombobox`.
 */
export function useLeadSearch(open: boolean) {
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [leads, setLeads] = useState<Lead[]>([])
  const [offset, setOffset] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)

  const listRef = useRef<HTMLDivElement>(null)
  const genRef = useRef(0)

  // Cierra el query al cerrar el combobox, ajustando el estado durante el
  // render (evita el set-state dentro de un efecto para un cambio de prop).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open) {
      setQuery('')
    }
  }

  // Debounce query → debounced (280 ms)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 280)
    return () => clearTimeout(t)
  }, [query])

  const doLoad = useCallback(async (q: string, off: number, reset: boolean) => {
    const gen = ++genRef.current
    try {
      const res = await searchLeads(q, off)
      if (gen !== genRef.current) {
        return
      }
      setLeads((prev) => (reset ? res.leads : [...prev, ...res.leads]))
      setOffset(off + res.leads.length)
      setHasMore(res.hasMore)
    } finally {
      if (gen === genRef.current) {
        setLoading(false)
      }
    }
  }, [])

  // Reset + reload whenever opens or debounced query changes. El loading
  // arranca durante el render (abajo) para no hacer setState sync en el efecto.
  const [prevDebounced, setPrevDebounced] = useState(debounced)
  if (open && (open !== prevOpen || debounced !== prevDebounced)) {
    setLoading(true)
  }
  if (debounced !== prevDebounced) {
    setPrevDebounced(debounced)
  }

  useEffect(() => {
    if (!open) {
      return
    }
    doLoad(debounced, 0, true)
  }, [open, debounced]) // eslint-disable-line react-hooks/exhaustive-deps

  // Infinite scroll — fires when user scrolls near the bottom of the list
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

  return { query, setQuery, leads, loading, hasMore, onScroll, listRef }
}
