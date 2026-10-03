'use client'

import { parseAsString, useQueryStates } from 'nuqs'
import { SearchX } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { CONTAINER_MANAGED_PARAMS } from '../../lib/containers'

/**
 * El estado vacío de un filtro que no devuelve ningún contenedor: dice que el
 * problema es el filtro y ofrece **quitarlo** (borra los params por nuqs con
 * `shallow: false`, no un `<Link>` sin query, que haría que `useFilterMemory`
 * restaure el filtro que se quería quitar).
 */
export function ContainersFilteredEmpty() {
  const [, setParams] = useQueryStates(
    Object.fromEntries(
      CONTAINER_MANAGED_PARAMS.map((p) => [p, parseAsString] as const),
    ),
    { history: 'push', shallow: false, scroll: false },
  )

  return (
    <EmptyState
      icon={<SearchX size={32} />}
      title="Ningún contenedor coincide con estos filtros"
      description="Hay contenedores cargados, pero ninguno cumple lo que filtraste. Quitá los filtros para volver a verlos."
      action={
        <button
          type="button"
          onClick={() =>
            void setParams(
              Object.fromEntries(
                CONTAINER_MANAGED_PARAMS.map((p) => [p, null]),
              ),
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
