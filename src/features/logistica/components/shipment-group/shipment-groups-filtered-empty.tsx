'use client'

import { parseAsString, useQueryStates } from 'nuqs'
import { SearchX } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { SHIPMENT_GROUP_MANAGED_PARAMS } from '../../lib/shipment-groups'

/**
 * El estado vacío de un filtro que no devuelve ningún embarque: dice que el problema es el filtro
 * y ofrece **quitarlos** (borrando los params de la URL por nuqs, como la hoja de contenedores de
 * China).
 */
export function ShipmentGroupsFilteredEmpty() {
  const [, setParams] = useQueryStates(
    Object.fromEntries(
      SHIPMENT_GROUP_MANAGED_PARAMS.map((p) => [p, parseAsString] as const),
    ),
    { history: 'push', shallow: false, scroll: false },
  )

  return (
    <EmptyState
      icon={<SearchX size={32} />}
      title="Ningún embarque coincide con estos filtros"
      description="Hay embarques cargados, pero ninguno cumple lo que filtraste. Quitá los filtros para volver a verlos."
      action={
        <button
          type="button"
          onClick={() =>
            void setParams(
              Object.fromEntries(
                SHIPMENT_GROUP_MANAGED_PARAMS.map((p) => [p, null]),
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
