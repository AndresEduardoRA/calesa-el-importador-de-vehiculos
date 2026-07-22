'use client'

import { LeadFormSection } from './form-section'
import type { UseLeadFormReturn } from './use-lead-form'

export function NotesField({
  form,
  className,
}: {
  form: UseLeadFormReturn
  className?: string
}) {
  const { notes, setNotes } = form

  return (
    <LeadFormSection title="Notas" {...(className ? { className } : {})}>
      <textarea
        name="notes"
        rows={4}
        className="textarea w-full"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Observaciones, intereses, referencias…"
      />
    </LeadFormSection>
  )
}
