'use client'

import { ChevronLeft, ChevronRight, Loader2, Trash2 } from 'lucide-react'
import { ContactStep } from './lead-form/contact-step'
import { DetailsStep } from './lead-form/details-step'
import { StepTabs } from './lead-form/step-tabs'
import { useLeadForm } from './lead-form/use-lead-form'
import type { LeadFormProps } from './lead-form/types'

export function LeadForm(props: LeadFormProps) {
  const form = useLeadForm(props)
  const { mode, step, setStep, goStep, stepStatus, saving, error, phoneCheck } =
    form

  return (
    <form onSubmit={form.handleSubmit} className="space-y-4">
      <StepTabs current={step} onSelect={setStep} status={stepStatus} />

      <ContactStep form={form} active={step === 1} />
      <DetailsStep
        form={form}
        active={step === 2}
        {...(props.states ? { states: props.states } : {})}
      />

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-line) pt-3">
        <div className="flex gap-2">
          {step > 1 && (
            <button
              type="button"
              onClick={() => goStep(-1)}
              className="btn btn-ghost btn-sm"
            >
              <ChevronLeft size={14} /> Anterior
            </button>
          )}
          {step < 2 && (
            <button
              type="button"
              onClick={() => goStep(1)}
              className="btn btn-ghost btn-sm"
            >
              Siguiente <ChevronRight size={14} />
            </button>
          )}
          {form.canDiscard && (
            <button
              type="button"
              onClick={form.discardDraft}
              className="btn btn-ghost btn-sm text-(--color-rust)"
            >
              <Trash2 size={14} /> Descartar borrador
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={
            saving || (mode === 'create' && phoneCheck?.available === false)
          }
          className="btn btn-copper"
        >
          {saving && <Loader2 size={15} className="animate-spin" />}
          {mode === 'create' ? 'Crear lead' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  )
}
