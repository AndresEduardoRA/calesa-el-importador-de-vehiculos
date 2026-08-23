import { Check, Circle, CircleDot, Lock } from 'lucide-react'
import { AccordionSection } from '@/components/ui/accordion-section'
import { StatePill } from '@/components/ui/ui'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import type {
  LogisticsStep,
  LogisticsStepStatus,
} from '@/features/logistica/lib/stepper-status'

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

export function LogisticsStepRow({ step }: { step: LogisticsStep }) {
  const { state, status, completedAt, blockedReason } = step
  const dateSuffix =
    status === 'completo' && completedAt ? ` · ${fmtDate(completedAt)}` : ''
  const title = `${state.name} — ${STEP_STATUS_LABEL[status]}${dateSuffix}`

  return (
    <AccordionSection
      title={title}
      icon={<StepIcon status={status} />}
      defaultOpen={status === 'en_curso'}
    >
      <div className="space-y-2 text-sm">
        <StatePill name={state.name} color={state.color} />
        {status === 'completo' && completedAt && (
          <p className="text-(--color-ink-faint)">
            Completado el {fmtDateTime(completedAt)}.
          </p>
        )}
        {status === 'en_curso' && (
          <p className="text-(--color-ink-faint)">Fase actual del vehículo.</p>
        )}
        {status === 'bloqueado' && blockedReason && (
          <p className="flex items-center gap-1 text-(--color-rust)">
            <Lock size={12} className="shrink-0" />
            {blockedReason}
          </p>
        )}
        {status === 'sin_registro' && (
          <p className="text-(--color-ink-faint)">
            Sin registro todavía para este vehículo.
          </p>
        )}
      </div>
    </AccordionSection>
  )
}
