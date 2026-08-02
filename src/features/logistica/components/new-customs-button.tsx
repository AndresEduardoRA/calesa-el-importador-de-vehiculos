'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { createCustomsDeclaration } from '../actions/customs-actions'
import { CustomsDeclarationFormModal } from './customs-form-modal'

export function NewCustomsDeclarationButton({
  brokers,
}: {
  brokers: { id: string; name: string }[]
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-primary">
        <Plus size={16} /> Nueva declaración
      </button>
      <CustomsDeclarationFormModal
        open={open}
        onClose={() => setOpen(false)}
        brokers={brokers}
        action={createCustomsDeclaration}
      />
    </>
  )
}
