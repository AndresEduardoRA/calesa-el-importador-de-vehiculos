'use client'

import { useState } from 'react'
import { Pencil } from 'lucide-react'
import type { Vehicle } from '@/types/database'
import { EditVehicleModal } from './edit-vehicle-modal'

export function EditVehicleButton({ vehicle }: { vehicle: Vehicle }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-ghost btn-sm"
      >
        <Pencil size={14} /> Editar
      </button>

      <EditVehicleModal
        open={open}
        onClose={() => setOpen(false)}
        vehicle={vehicle}
      />
    </>
  )
}
