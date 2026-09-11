'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { LeadCombobox } from '@/features/leads/components/lead-combobox'
import { linkWebContactToLead } from '../actions'

export function LinkWebContactLeadModal({
  refCode,
  onClose,
  onLinked,
}: {
  refCode: string
  onClose: () => void
  onLinked: (leadId: string) => void
}) {
  const [lead, setLead] = useState<{ id: string; name: string } | null>(null)
  const [pending, startTransition] = useTransition()

  function handleLink() {
    if (!lead) {
      return
    }
    startTransition(async () => {
      const res = await linkWebContactToLead(refCode, lead.id)
      if (res.error) {
        toast.error(res.error)
        return
      }
      toast.success('Vinculado al lead')
      onLinked(lead.id)
      onClose()
    })
  }

  return (
    <Modal open onClose={onClose} title="Vincular a un lead">
      <div className="space-y-4">
        <Field label="Lead">
          <LeadCombobox value={lead} onChange={setLead} />
        </Field>

        <div className="flex justify-end gap-2 border-t border-(--color-line) pt-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleLink}
            disabled={pending || !lead}
            className="btn btn-primary"
          >
            Vincular
          </button>
        </div>
      </div>
    </Modal>
  )
}
