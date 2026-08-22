import type { VehicleState, VehicleStateHistory } from '@/types/database'
import { isBoardPhaseState } from './board-phases'

export type LogisticsStepStatus =
  'completo' | 'en_curso' | 'bloqueado' | 'sin_registro'

export interface LogisticsStep {
  state: VehicleState
  status: LogisticsStepStatus
  /** `changed_at` de la fila de `vehicle_state_history` que marcó "completo". */
  completedAt: string | null
  /** Motivo de `blockedReasons[state.id]`, solo si `status === 'bloqueado'`. */
  blockedReason: string | null
}

/**
 * Deriva los 12 pasos del `LogisticsStepper` a partir de datos ya resueltos
 * (sin I/O propio). La llama `vehiculos/queries/vehicle-flow.ts`, fuente
 * única del flujo (F2 del rediseño) — el componente solo renderiza el
 * resultado. Mismo criterio de "fase" que las columnas del tablero
 * (`isBoardPhaseState`), en orden de `sort_order`.
 *
 * Cuatro estados, no cinco: el modelo completo del rediseño distingue
 * "pendiente" (posterior al actual, sin historial) de "omitido" (anterior,
 * sin historial). Acá se colapsan a propósito en un solo "sin_registro" — es
 * la simplificación pedida para F1, no un descuido.
 */
export function deriveLogisticsSteps({
  allStates,
  currentState,
  blockedReasons,
  history,
}: {
  allStates: VehicleState[]
  currentState: VehicleState | null
  /** stateId -> motivo de bloqueo, ya calculado por la página (`targets` +
   *  `missingRequirementsByState`). Solo cubre destinos alcanzables desde el
   *  estado actual. */
  blockedReasons: Record<string, string>
  history: VehicleStateHistory[]
}): LogisticsStep[] {
  const phases = allStates
    .filter(isBoardPhaseState)
    .sort((a, b) => a.sort_order - b.sort_order)

  return phases.map((state) => {
    if (state.id === currentState?.id) {
      return {
        state,
        status: 'en_curso',
        completedAt: null,
        blockedReason: null,
      }
    }

    const completedRow = history.find((h) => h.to_state_id === state.id)
    if (completedRow) {
      return {
        state,
        status: 'completo',
        completedAt: completedRow.changed_at,
        blockedReason: null,
      }
    }

    const blockedReason = blockedReasons[state.id]
    if (blockedReason) {
      return { state, status: 'bloqueado', completedAt: null, blockedReason }
    }

    return {
      state,
      status: 'sin_registro',
      completedAt: null,
      blockedReason: null,
    }
  })
}
