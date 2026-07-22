'use client'

import { Loader2, Trash2 } from 'lucide-react'
import { ContactFields } from './lead-form/contact-fields'
import { DetailsFields } from './lead-form/details-fields'
import { useLeadForm } from './lead-form/use-lead-form'
import type { LeadFormProps } from './lead-form/types'

export function LeadForm(props: LeadFormProps) {
  const form = useLeadForm(props)
  const { mode, saving, error, phoneCheck } = form

  return (
    <form onSubmit={form.handleSubmit} className="space-y-5">
      <ContactFields form={form} />
      <DetailsFields
        form={form}
        {...(props.states ? { states: props.states } : {})}
      />

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-line) pt-3">
        {form.canDiscard ? (
          <button
            type="button"
            onClick={form.discardDraft}
            className="btn btn-ghost btn-sm text-(--color-rust)"
          >
            <Trash2 size={14} /> Descartar borrador
          </button>
        ) : (
          <span />
        )}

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
