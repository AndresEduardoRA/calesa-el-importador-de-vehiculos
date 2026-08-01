'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { createShipment } from '../actions/shipments-actions'
import { ShipmentFormModal } from './shipment-form-modal'

export function NewShipmentButton({
  ports,
  contactCompanies,
}: {
  ports: { id: string; name: string }[]
  contactCompanies: { id: string; name: string }[]
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-primary">
        <Plus size={16} /> Nuevo embarque
      </button>
      <ShipmentFormModal
        open={open}
        onClose={() => setOpen(false)}
        ports={ports}
        carriers={contactCompanies}
        action={createShipment}
      />
    </>
  )
}
