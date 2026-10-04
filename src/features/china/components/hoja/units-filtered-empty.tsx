'use client'

import { parseAsString, useQueryStates } from 'nuqs'
import { SearchX } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { CHINA_MANAGED_PARAMS } from '../../lib/china-filters'

/**
 * El estado vacío de un filtro que no devuelve nada: dice que el problema es el filtro (hay
 * unidades cargadas) y ofrece **quitarlos**.
 *
 * Quitar es borrar los params de la URL por nuqs (`shallow: false`, para que el servidor vuelva a
 * consultar), no un `<Link href="/china">`: el enlace sin query haría que `useFilterMemory`
 * restaure la última selección, y el filtro que se quería quitar volvería.
 */
export function UnitsFilteredEmpty() {
  const [, setParams] = useQueryStates(
    Object.fromEntries(
      CHINA_MANAGED_PARAMS.map((p) => [p, parseAsString] as const),
    ),
    { history: 'push', shallow: false, scroll: false },
  )

  return (
    <EmptyState
      icon={<SearchX size={32} />}
      title="Ninguna unidad coincide con estos filtros"
      description="Hay unidades cargadas, pero ninguna cumple lo que filtraste. Quitá los filtros para volver a verlas todas."
      action={
        <button
          type="button"
          onClick={() =>
            void setParams(
              Object.fromEntries(CHINA_MANAGED_PARAMS.map((p) => [p, null])),
            )
          }
          className="btn btn-copper btn-sm"
        >
          Quitar filtros
        </button>
      }
    />
  )
}
