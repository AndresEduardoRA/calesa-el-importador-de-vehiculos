'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { createLead } from '@/features/leads/actions'
import { LeadForm } from '@/features/leads/components/lead-form'

export function NewLeadButton({
  className = 'btn btn-primary',
  canManageOrigins,
}: {
  className?: string
  canManageOrigins?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        <Plus size={15} /> Nuevo lead
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nuevo lead"
        size="2xl"
      >
        <LeadForm
          action={createLead}
          mode="create"
          canManageOrigins={canManageOrigins ?? false}
          onSuccess={(id) => {
            toast.success('Lead creado')
            setOpen(false)
            if (id) {
              router.push(`/leads/${id}`)
            } else {
              router.refresh()
            }
          }}
          onClaimSuccess={(id) => {
            toast.success('Lead reclamado')
            setOpen(false)
            router.push(`/leads/${id}`)
          }}
        />
      </Modal>
    </>
  )
}
