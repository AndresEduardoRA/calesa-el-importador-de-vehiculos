'use client'

import { StatePill } from '@/components/ui/ui'
import type { VehicleState } from '@/types/database'

/**
 * Fila de fases clicables — botón por estado, con el nombre y el color reales
 * del catálogo (`StatePill`). Abre el detalle de la fase (`onSelect`).
 *
 * No es un diagrama nuevo: es la lista simple que usan los tramos sin
 * recorrido propio (Subasta, Venta y entrega, Jubiladas). El tramo de la
 * cadena tiene su propio gráfico principal, `LogisticsStepper` reusado — ver
 * `cadena-tab.tsx`.
 */
export function PhaseList({
  states,
  onSelect,
  emptyLabel = 'No hay fases en este tramo.',
}: {
  states: VehicleState[]
  onSelect: (state: VehicleState) => void
  emptyLabel?: string
}) {
  if (states.length === 0) {
    return <p className="text-sm text-(--color-ink-faint)">{emptyLabel}</p>
  }

  return (
    <div className="flex flex-wrap gap-2">
      {states.map((state) => (
        <button
          key={state.id}
          type="button"
          onClick={() => onSelect(state)}
          className="cursor-pointer rounded-full transition-opacity hover:opacity-80"
        >
          <StatePill name={state.name} color={state.color} />
        </button>
      ))}
    </div>
  )
}
