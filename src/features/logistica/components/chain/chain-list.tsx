'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ChevronDown, Loader2 } from 'lucide-react'
import { ChainTable } from './chain-table'
import { fetchChainPage } from '../../queries/chain-page.client'
import {
  countChainRows,
  mergeChainGroups,
  type ChainGroup,
} from '../../lib/chain-groups'
import { buildLogisticsQueryString } from '../../lib/logistics-filters'

/**
 * La tabla más su pie: «Mostrando N de M en la cadena» + «Cargar 20 más».
 *
 * **Paginación explícita de tipo «cargar más»**, no scroll infinito ni páginas
 * numeradas — es lo que dibuja el prototipo (§B.2), y encaja con una pantalla
 * que se lee de arriba abajo por fase: saltar a la página 4 no significa nada
 * cuando lo que importa es en qué fase se corta la lista.
 *
 * Tres cosas que el pie tiene que distinguir y que sin cuidado se ven igual:
 * quedan filas por traer, no quedan más, y **falló el pedido**. Sin la
 * tercera, un error de red se lee como «ya está todo».
 */
export function ChainList({
  initialGroups,
  total,
  pageSize,
  canAdvance,
  avgDaysByPhase,
  onAdvance,
}: {
  initialGroups: ChainGroup[]
  total: number
  pageSize: number
  canAdvance: boolean
  avgDaysByPhase: Record<string, number | null>
  onAdvance: (
    vehicleId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const searchParams = useSearchParams()
  const [groups, setGroups] = useState(initialGroups)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  // El servidor volvió a renderizar (filtro nuevo, o `router.refresh()` tras
  // avanzar un vehículo): lo que se había traído con «Cargar más» ya no
  // aplica y hay que volver a la página 1.
  //
  // Se ajusta EN RENDER, no en un `useEffect`: React re-renderiza de inmediato
  // sin pintar el estado viejo, mientras que el efecto pintaría una vez la
  // lista vieja y otra la nueva. Y el testigo es la IDENTIDAD de las props, no
  // un contador — un contador se rompe con la doble invocación de StrictMode,
  // que es la lección que dejó el listado de leads.
  const [seenGroups, setSeenGroups] = useState(initialGroups)
  if (seenGroups !== initialGroups) {
    setSeenGroups(initialGroups)
    setGroups(initialGroups)
    setPage(1)
    setFailed(null)
  }

  const shown = countChainRows(groups)
  const hasMore = shown < total

  async function loadMore() {
    setLoading(true)
    setFailed(null)
    try {
      const next = page + 1
      const result = await fetchChainPage({
        page: next,
        filterQuery: buildLogisticsQueryString(
          Object.fromEntries(searchParams),
          { page: null },
        ),
      })
      setGroups((prev) => mergeChainGroups(prev, result.groups))
      setPage(next)
    } catch (e) {
      setFailed(
        e instanceof Error ? e.message : 'No se pudieron cargar más vehículos.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-0">
      <ChainTable
        groups={groups}
        avgDaysByPhase={avgDaysByPhase}
        canAdvance={canAdvance}
        onAdvance={onAdvance}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
        <span className="text-[12.5px] text-(--color-ink-faint)">
          Mostrando <span className="tabular">{shown}</span> de{' '}
          <span className="tabular">{total}</span> en la cadena
          {failed ? (
            <span className="ml-2 text-(--color-rust-ink)">{failed}</span>
          ) : null}
        </span>
        {hasMore ? (
          <button
            type="button"
            onClick={loadMore}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-(--color-copper-ink) hover:underline disabled:opacity-60"
          >
            {loading ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <ChevronDown size={12} />
            )}
            {loading
              ? 'Cargando…'
              : failed
                ? 'Reintentar'
                : `Cargar ${Math.min(pageSize, total - shown)} más`}
          </button>
        ) : null}
      </div>
    </div>
  )
}
