import { StatePill } from '@/components/ui/ui'
import type {
  LogisticsStep,
  LogisticsStepStatus,
} from '@/features/logistica/lib/stepper-status'
import { STEP_STATUS_LABEL, StepIcon } from './logistics-step-row'

/** Color del segmento. Es refuerzo: la posición ya va en texto ("paso 4 de 12")
 *  y la fase actual va nombrada debajo, con icono. Nunca solo color. */
const SEGMENT_CLASS: Record<LogisticsStepStatus, string> = {
  completo: 'bg-(--color-pine)',
  en_curso: 'bg-(--color-copper)',
  bloqueado: 'bg-(--color-rust)',
  sin_registro: 'bg-(--color-line-strong)',
}

/**
 * El mismo flujo que `LogisticsStepper`, en el ancho de una barra lateral.
 *
 * `LogisticsStepper` son 12 acordeones dentro de una `Card` — correcto en el
 * detalle logístico, imposible en la ficha comercial, donde la sección
 * "Logística" es una columna angosta. Esta variante colapsa los 12 pasos en una
 * tira de segmentos y deja en texto lo único que se pierde: en qué paso va y
 * cómo se llama.
 *
 * Presentacional puro, igual que el grande: recibe los `steps` ya derivados por
 * `deriveLogisticsSteps` y no consulta ni deriva nada. Comparte con él el
 * vocabulario (`STEP_STATUS_LABEL`, `StepIcon`) para que "En curso" y
 * "Bloqueado" signifiquen y se vean lo mismo en las dos features.
 */
export function LogisticsMiniStepper({ steps }: { steps: LogisticsStep[] }) {
  if (steps.length === 0) {
    return null
  }

  const currentIndex = steps.findIndex((s) => s.status === 'en_curso')
  const current = currentIndex >= 0 ? steps[currentIndex] : undefined
  const completed = steps.filter((s) => s.status === 'completo').length

  return (
    <div className="space-y-2">
      <div
        className="flex gap-0.5"
        role="img"
        aria-label={
          current
            ? `Fase ${currentIndex + 1} de ${steps.length}: ${current.state.name}`
            : `Fuera de la cadena logística. ${completed} de ${steps.length} fases completas`
        }
      >
        {steps.map((step) => (
          <span
            key={step.state.id}
            title={`${step.state.name} — ${STEP_STATUS_LABEL[step.status]}`}
            className={`h-1.5 flex-1 rounded-full ${SEGMENT_CLASS[step.status]}`}
          />
        ))}
      </div>

      {current ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <StepIcon status={current.status} />
            <StatePill name={current.state.name} color={current.state.color} />
          </span>
          <span className="text-xs text-(--color-ink-faint)">
            Fase {currentIndex + 1} de {steps.length}
          </span>
        </div>
      ) : (
        <p className="text-xs text-(--color-ink-faint)">
          Fuera de la cadena logística · {completed} de {steps.length} fases
          completas
        </p>
      )}
    </div>
  )
}
