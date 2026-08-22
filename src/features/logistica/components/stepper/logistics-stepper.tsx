import { Route } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import type { VehicleState, VehicleStateHistory } from '@/types/database'
import { deriveLogisticsSteps } from '@/features/logistica/lib/stepper-status'
import { LogisticsStepRow } from './logistics-step-row'

/**
 * Los 12 pasos de la cadena logística (`isBoardPhaseState`), con su estado
 * derivado de datos que la página ya trae — presentacional puro, no consulta
 * nada. Aditivo sobre `VehicleStateHistoryCard`, que se queda debajo tal cual.
 */
export function LogisticsStepper({
  allStates,
  currentState,
  blockedReasons,
  history,
}: {
  allStates: VehicleState[]
  currentState: VehicleState | null
  blockedReasons: Record<string, string>
  history: VehicleStateHistory[]
}) {
  const steps = deriveLogisticsSteps({
    allStates,
    currentState,
    blockedReasons,
    history,
  })

  return (
    <Card className="p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <Route size={16} className="text-(--color-copper)" /> Flujo logístico
      </h2>
      <div className="space-y-2">
        {steps.map((step) => (
          <LogisticsStepRow key={step.state.id} step={step} />
        ))}
      </div>
    </Card>
  )
}
