import { AlertTriangle } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { formatDaysInState } from '../../lib/days-in-state'
import type { ChainStanding } from '../../lib/vehicle-journey'
import type { VehicleState } from '@/types/database'

/**
 * El estado real de un vehículo que **no está en ninguna de las 12 fases**,
 * dibujado por fuera del recorrido.
 *
 * §E.1 del rediseño lo pide explícitamente: en ese caso el recorrido no tiene
 * ningún nodo `actual`, y dejar los 12 nodos en gris sin decir nada se leería
 * como "no arrancó" — que es falso para un vehículo histórico que pasó por
 * media cadena y quedó parado en un estado jubilado.
 *
 * Dos textos distintos porque son dos cosas distintas:
 *
 *  · **Jubilada** — "En tránsito", "En aduana", "Liberado de aduana" siguen
 *    marcadas `is_logistics_phase = true` a propósito; las filtra `is_active`,
 *    no la bandera. Si alguna vez se reactivan, vuelven solas al recorrido. Y
 *    el vehículo **no está atrapado**: `change_vehicle_state()` valida
 *    `is_active` del estado DESTINO, no del origen.
 *  · **Fuera de la cadena** — "Reservado", "Entregado", o sin estado: nunca
 *    fueron logística y no hay nada que reactivar.
 */
export function RetiredPhaseNotice({
  standing,
  currentState,
  daysInState,
  totalSteps,
}: {
  standing: ChainStanding
  currentState: VehicleState | null
  daysInState: number | null
  /** Cuántas fases tiene hoy el recorrido. Sale de `deriveLogisticsSteps()`, o
   *  sea de `vehicle_states`: son 12 en el seed, pero la pantalla de
   *  configuración las puede agregar y desactivar, y un número escrito a mano
   *  acá empezaría a mentir el día que alguien lo haga (G11). */
  totalSteps: number
}) {
  if (standing === 'in_chain') {
    return null
  }

  const isRetired = standing === 'retired_phase'

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--color-line) bg-(--color-paper-soft) px-4 py-3">
      <AlertTriangle
        size={15}
        className="shrink-0 text-(--color-ink-faint)"
        aria-hidden
      />
      <StatePill
        name={currentState?.name ?? null}
        color={currentState?.color}
      />
      <p className="min-w-0 text-sm text-(--color-ink-soft)">
        {isRetired
          ? `Fase jubilada: sigue siendo logística, pero ya no es una de las ${totalSteps} del recorrido. Si se reactiva, el vehículo vuelve solo.`
          : 'Fuera de la cadena logística: este estado no es una fase de importación.'}
      </p>
      {daysInState != null ? (
        <span className="ml-auto shrink-0 text-xs text-(--color-ink-faint)">
          {formatDaysInState(daysInState)}
        </span>
      ) : null}
    </div>
  )
}
