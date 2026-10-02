'use client'

import { parseAsString, useQueryStates } from 'nuqs'
import { SearchX } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { PEDIDOS_MANAGED_PARAMS } from '../../lib/pedidos-filters'

/**
 * El estado vacío de un filtro que no devuelve nada: dice que el problema es el
 * filtro (hay repuestos cargados) y ofrece **quitarlos**.
 *
 * Quitar es borrar los params de la URL por nuqs (`shallow: false`, para que el
 * servidor vuelva a consultar), no un `<Link href="/repuestos">`: el enlace sin
 * query haría que `useFilterMemory` restaure la última selección, y el filtro
 * que se quería quitar volvería.
 */
export function PedidosFilteredEmpty({
  closedHidden = false,
}: {
  /** Los proyectos cerrados están ocultos (no se pidió `?cerrados=1`): puede ser la causa. */
  closedHidden?: boolean
}) {
  const [, setParams] = useQueryStates(
    Object.fromEntries(
      PEDIDOS_MANAGED_PARAMS.map((p) => [p, parseAsString] as const),
    ),
    { history: 'push', shallow: false, scroll: false },
  )

  return (
    <EmptyState
      icon={<SearchX size={32} />}
      title="Ningún repuesto coincide con estos filtros"
      description={`Hay repuestos cargados, pero ninguno cumple lo que filtraste.${
        closedHidden
          ? ' Los proyectos cerrados no se muestran: marcá «Incluir cerrados» para verlos.'
          : ''
      } Quitá los filtros para volver a verlos todos.`}
      action={
        <button
          type="button"
          onClick={() =>
            void setParams(
              Object.fromEntries(PEDIDOS_MANAGED_PARAMS.map((p) => [p, null])),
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
