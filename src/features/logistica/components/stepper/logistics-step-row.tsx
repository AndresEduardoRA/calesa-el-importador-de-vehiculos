import { Check, Circle, CircleDot, Lock } from 'lucide-react'
import type { LogisticsStepStatus } from '@/features/logistica/lib/stepper-status'

/**
 * El **vocabulario** de un paso del recorrido: cómo se llama cada estado y con
 * qué forma se dibuja. Nada más.
 *
 * Hasta G11 este archivo tenía además `LogisticsStepRow`, la fila de acordeón
 * vertical del drawer operativo. El drawer se retiró y el recorrido es
 * horizontal (`LogisticsStepper`), así que la fila se fue con él; lo que queda
 * es justo lo que comparten `LogisticsStepper` y `LogisticsMiniStepper`.
 */

/** Vocabulario del paso. Exportado porque `LogisticsMiniStepper` lo comparte:
 *  el estado de una fase se llama igual en el detalle y en la ficha comercial. */
export const STEP_STATUS_LABEL: Record<LogisticsStepStatus, string> = {
  completo: 'Completo',
  en_curso: 'En curso',
  bloqueado: 'Bloqueado',
  sin_registro: 'Sin registro',
}

/** Los iconos llevan forma además de color: la identidad del paso nunca depende solo del color. */
export function StepIcon({ status }: { status: LogisticsStepStatus }) {
  switch (status) {
    case 'completo':
      return <Check size={14} className="text-(--color-pine)" />
    case 'en_curso':
      return <CircleDot size={14} className="text-(--color-copper)" />
    case 'bloqueado':
      return <Lock size={14} className="text-(--color-rust)" />
    case 'sin_registro':
      return <Circle size={14} className="text-(--color-ink-faint)" />
  }
}
