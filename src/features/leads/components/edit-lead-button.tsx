'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Pencil } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { updateLead } from '@/features/leads/actions'
import { LeadForm } from '@/features/leads/components/lead-form'
import type { LeadPhone, LeadType } from '@/types/database'

export function EditLeadButton({
  leadId,
  initial,
  initialPhones,
  initialPrimaryPhone,
  isCreator,
  canManageOrigins,
  className = 'btn btn-ghost',
  children,
}: {
  leadId: string
  canManageOrigins?: boolean
  initial: {
    full_name?: string
    primary_phone?: string | null
    type?: LeadType
    address?: string | null
    age?: number | null
    notes?: string | null
    city?: string | null
    country?: string | null
    gender?: string | null
    origin?: string | null
  }
  initialPhones: Pick<LeadPhone, 'id' | 'phone' | 'label'>[]
  initialPrimaryPhone: string | null
  isCreator: boolean
  className?: string
  /** Rótulo del botón que abre el editor; por defecto, «Editar». */
  children?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children ?? (
          <>
            <Pencil size={14} /> Editar
          </>
        )}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Editar lead"
        size="2xl"
      >
        <LeadForm
          action={(fd) => updateLead(leadId, fd)}
          initial={initial}
          initialPhones={initialPhones}
          initialPrimaryPhone={initialPrimaryPhone}
          isCreator={isCreator}
          canManageOrigins={canManageOrigins ?? false}
          mode="edit"
          onSuccess={() => {
            toast.success('Lead actualizado')
            setOpen(false)
          }}
        />
      </Modal>
    </>
  )
}
