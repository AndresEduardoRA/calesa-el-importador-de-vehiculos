'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchDealerVehiclesPage } from '@/features/catalogo/queries/dealer-vehicles.client'
import {
  appendDealerPage,
  dealerSearchState,
  nextPageLimit,
  renderCapReached,
  type DealerSearchState,
} from '@/features/catalogo/lib/dealer-list'
import {
  dealerFiltersKey,
  dealerRpcArgsFromKey,
  type DealerListFilters,
} from '@/features/catalogo/lib/dealer-filters'
import type { VehicleType } from '@/features/cotizaciones/usa/types'
import type { DealerStatus, DealerVehicleRow } from '@/features/catalogo/types'

/** Lo que dejó el último pedido de la lista, con la consulta a la que pertenece. */
interface ListResult {
  query: string
  rows: DealerVehicleRow[]
  hasMore: boolean
  error: boolean
}

export interface DealerVehicleList {
  /** Qué hace la pantalla con el término: lista, «escribí al menos 3 letras» o búsqueda. */
  mode: DealerSearchState
  rows: DealerVehicleRow[]
  /** Hay otra página (la RPC devolvió la fila de más). */
  hasMore: boolean
  loading: boolean
  /** El primer pedido de esta consulta falló. */
  error: boolean
  /** Hay más fichas pero ya se dibujó el tope: «afiná la búsqueda». */
  capReached: boolean
  /** El estado de «Cargar más». */
  more: 'idle' | 'loading' | 'error'
  loadMore: () => Promise<void>
  /** Vuelve a pedir la primera página (tras crear o editar, o tras un error). */
  refresh: () => void
}

/**
 * La lista de fichas dealer con cursor, «Cargar más» y el tope de dibujo: la lógica
 * que comparten la pestaña Dealer de `/vehiculos` y el drawer de elegir del cotizador
 * (una sola forma de leer, una sola de paginar: docs/catalogo-dealer.md §8).
 *
 * **Un solo pedido por página**, con la RPC `search_dealer_vehicles`. Una lectura de
 * cliente no la alcanza ninguna revalidación: tras mutar, `refresh()` vuelve a pedir
 * (el caso (a)/(d) de `CLAUDE.md`). Un error no se toma por «no hay fichas».
 *
 * Con 1–2 letras no consulta (`mode === 'too-short'`). `enabled: false` tampoco
 * (el drawer cerrado no pide nada).
 *
 * Los filtros de ficha (`filters`, D6) son opcionales: el drawer del cotizador no los
 * pasa y pide lo de siempre.
 */
export function useDealerVehicleList({
  q,
  status,
  type = null,
  filters = null,
  enabled = true,
}: {
  q: string
  status: DealerStatus
  /** Sólo las fichas de este tipo (el filtro de la pestaña); sin él, todas. */
  type?: VehicleType | null
  /** Los filtros de ficha de la pestaña, ya validados por la página. */
  filters?: DealerListFilters | null
  enabled?: boolean
}): DealerVehicleList {
  const mode = dealerSearchState(q)
  // Los filtros entran a la clave como texto (en un orden fijo): un objeto NUEVO con los mismos valores —cada render del
  // servidor baja uno, p. ej. al abrir el drawer con ?dvid=— no vuelve a pedir ni pierde lo cargado con «Cargar más».
  const filtersKey = filters ? dealerFiltersKey(filters) : ''
  const rpcFilters = useMemo(
    () => dealerRpcArgsFromKey(filtersKey),
    [filtersKey],
  )
  // El tipo y los filtros entran a la clave de la consulta: cambiar cualquiera descarta lo cargado y la lista vuelve a la
  // primera página (el cursor de otro filtro no vale para éste).
  const query = JSON.stringify({ q: q.trim(), status, type, f: filtersKey })

  const [result, setResult] = useState<ListResult | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [more, setMore] = useState<'idle' | 'loading' | 'error'>('idle')
  // Cada pedido de la primera página invalida los «Cargar más» que quedaron en vuelo.
  const generation = useRef(0)

  useEffect(() => {
    if (!enabled || mode === 'too-short') {
      return
    }
    generation.current += 1
    let active = true
    const limit = nextPageLimit(0)
    fetchDealerVehiclesPage({ q, status, type, filters: rpcFilters, limit })
      .then((fetched) => {
        if (active) {
          const page = appendDealerPage([], fetched, limit)
          setResult({ query, ...page, error: false })
          setMore('idle')
        }
      })
      .catch(() => {
        if (active) {
          setResult({ query, rows: [], hasMore: false, error: true })
        }
      })
    return () => {
      active = false
    }
    // `query` es la forma serializada de `q` + `status` + `type` + los filtros (`rpcFilters` cambia sólo con su clave).
  }, [enabled, mode, q, status, type, rpcFilters, query, refreshToken])

  const current = result?.query === query ? result : null
  const rows = useMemo(() => current?.rows ?? [], [current])
  const hasMore = current?.hasMore ?? false

  const loadMore = useCallback(async () => {
    const last = rows[rows.length - 1]
    const limit = nextPageLimit(rows.length)
    if (!last || limit === 0) {
      return
    }
    const mine = generation.current
    setMore('loading')
    try {
      const fetched = await fetchDealerVehiclesPage({
        q,
        status,
        type,
        filters: rpcFilters,
        after: last,
        limit,
      })
      if (mine !== generation.current) {
        return
      }
      setResult((prev) => {
        if (!prev || prev.query !== query) {
          return prev
        }
        const page = appendDealerPage(prev.rows, fetched, limit)
        return { ...prev, ...page }
      })
      setMore('idle')
    } catch {
      if (mine === generation.current) {
        setMore('error')
      }
    }
  }, [rows, q, status, type, rpcFilters, query])

  const refresh = useCallback(() => setRefreshToken((t) => t + 1), [])

  return {
    mode,
    rows,
    hasMore,
    loading: enabled && mode !== 'too-short' && current === null,
    error: current?.error ?? false,
    capReached: renderCapReached(rows.length, hasMore),
    more,
    loadMore,
    refresh,
  }
}
