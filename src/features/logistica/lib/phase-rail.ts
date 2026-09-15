import { fmtDate } from '@/lib/dates'
import type { VehicleState } from '@/types/database'
import { previousCompletedStep } from './vehicle-journey'
import type { LogisticsStep } from './stepper-status'

export type PhaseRailKey = 'anterior' | 'actual' | 'sigue'

const KICKER: Record<PhaseRailKey, string> = {
  anterior: 'Antes',
  actual: 'Ahora',
  sigue: 'Sigue',
}

export interface PhaseRailColumn {
  key: PhaseRailKey
  kicker: string
  /** `null` junto con `step`: no hay fase anterior (recién entrando a la
   *  cadena) o no hay fase siguiente por el camino feliz (fin del camino
   *  sembrado, o sin transición hacia adelante configurada). */
  state: VehicleState | null
  /** 1-based sobre `totalSteps`. `null` junto con `state`. */
  step: number | null
  totalSteps: number
  meta: string
  /** `true` solo en `sigue`, cuando el destino tiene requisitos bloqueantes
   *  pendientes — para que quien lo pinte no tenga que adivinarlo parseando
   *  `meta`. Siempre `false` en `anterior`/`actual`. */
  blocked: boolean
}

/**
 * Las tres columnas del riel de `1a`: anterior, actual, siguiente — nunca
 * las doce. El recorrido completo se mira en el cajón *Bitácora*
 * (`LogisticsStepper`, sin tocar); acá es solo el tramo que importa para
 * decidir el próximo paso.
 *
 * `sigue` es el destino del camino feliz (`nextBoardPhase`, resuelto por
 * quien llama — no acá, para no calcularlo dos veces con la tarjeta de
 * decisión, que necesita el mismo destino). Es el mismo criterio que usa
 * `logistics_chain_summary()` en SQL: si esta pantalla eligiera el
 * "siguiente" con otra regla, esta pantalla y `/logistica/cadena` podrían
 * nombrar fases distintas para el mismo vehículo.
 *
 * El conteo de lo que falta en `sigue` es `missingBlockingCount`, que quien
 * llama resuelve con la MISMA partición que ya usa la tarjeta de decisión
 * (`buildDecisionCard`, sobre `requirementsByState[destino]` +
 * `approvedTypeIds`) — no es una regla nueva ni un segundo cálculo, es el
 * mismo número.
 *
 * Devuelve `[]` cuando el vehículo no está en ninguna fase de la cadena
 * (`currentState` es `null`, o no hay ningún paso `en_curso` en `steps`):
 * no hay antes/ahora/después que mostrar, y `RetiredPhaseNotice` ya explica
 * por qué.
 */
export function buildPhaseRailColumns({
  steps,
  currentState,
  nextState,
  daysInState,
  avgDaysInCurrentPhase,
  missingBlockingCount,
}: {
  steps: LogisticsStep[]
  currentState: VehicleState | null
  /** Destino del camino feliz, ya resuelto con `nextBoardPhase()`. `null` =
   *  fin del camino sembrado, o sin transición hacia adelante configurada. */
  nextState: VehicleState | null
  /** Días en la fase actual. `null` = sin fecha de entrada registrada. */
  daysInState: number | null
  /** Promedio de estadías cerradas de la fase actual. `null` = sin datos. */
  avgDaysInCurrentPhase: number | null
  /** Requisitos bloqueantes de `nextState` sin aprobar. Ignorado si
   *  `nextState` es `null`. */
  missingBlockingCount: number
}): PhaseRailColumn[] {
  const currentIndex = steps.findIndex((s) => s.status === 'en_curso')
  if (!currentState || currentIndex < 0) {
    return []
  }
  const totalSteps = steps.length

  const prev = previousCompletedStep(steps)
  const anterior: PhaseRailColumn = {
    key: 'anterior',
    kicker: KICKER.anterior,
    state: prev?.state ?? null,
    step: prev ? steps.indexOf(prev) + 1 : null,
    totalSteps,
    meta: prev?.completedAt
      ? `Cerrada el ${fmtDate(prev.completedAt)}.`
      : 'Todavía no hay una fase anterior en la cadena.',
    blocked: false,
  }

  const actual: PhaseRailColumn = {
    key: 'actual',
    kicker: KICKER.actual,
    state: currentState,
    step: currentIndex + 1,
    totalSteps,
    meta:
      daysInState != null
        ? avgDaysInCurrentPhase != null
          ? `${daysInState} d · lo normal acá son ${Math.round(avgDaysInCurrentPhase)}.`
          : `${daysInState} d.`
        : 'Sin fecha de entrada registrada.',
    blocked: false,
  }

  const missing = nextState ? missingBlockingCount : 0
  const sigue: PhaseRailColumn = {
    key: 'sigue',
    kicker: KICKER.sigue,
    state: nextState,
    step: nextState
      ? (() => {
          const i = steps.findIndex((s) => s.state.id === nextState.id)
          return i < 0 ? null : i + 1
        })()
      : null,
    totalSteps,
    meta: !nextState
      ? 'No hay una fase siguiente configurada en la cadena.'
      : missing > 0
        ? `Falta ${missing} documento${missing === 1 ? '' : 's'} que frena${missing === 1 ? '' : 'n'} la salida.`
        : 'Sin requisitos pendientes.',
    blocked: missing > 0,
  }

  return [anterior, actual, sigue]
}
