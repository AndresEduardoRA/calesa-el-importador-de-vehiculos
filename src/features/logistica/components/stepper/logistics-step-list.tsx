import { Route } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import type { LogisticsStep } from '@/features/logistica/lib/stepper-status'
import { LogisticsStepRow } from './logistics-step-row'

/**
 * Los 12 pasos de la cadena logística en **acordeón vertical**, uno por fila,
 * con la fecha de cada paso y el motivo de bloqueo desplegables.
 *
 * Es el `LogisticsStepper` de antes de G5, movido acá tal cual. Cuando la
 * página del vehículo pasó al recorrido horizontal del prototipo, el tab
 * "Flujo" del drawer operativo se quedó sin superficie: 12 nodos horizontales
 * en un panel de ~440 px son ilegibles —las etiquetas son el `name` completo de
 * `vehicle_states`, no hay nombres cortos en el catálogo (§B.9 del rediseño)—
 * y además el acordeón muestra por paso cosas que el recorrido no tiene lugar
 * para mostrar. Así que en vez de degradar el drawer, se separaron: el
 * horizontal es de la página, este es del drawer.
 *
 * **No es una segunda verdad**: los dos reciben los mismos `LogisticsStep[]` ya
 * derivados por `deriveLogisticsSteps` y comparten el vocabulario
 * (`STEP_STATUS_LABEL`, `StepIcon`) con `LogisticsStepRow` y con
 * `LogisticsMiniStepper`. Presentacional puro, no deriva ni consulta nada.
 *
 * Muere con el drawer, en G11.
 */
export function LogisticsStepList({ steps }: { steps: LogisticsStep[] }) {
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
