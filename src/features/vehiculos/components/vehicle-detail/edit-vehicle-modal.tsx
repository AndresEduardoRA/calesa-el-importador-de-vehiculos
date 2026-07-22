'use client'

import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import type { Vehicle } from '@/types/database'
import { VehicleForm } from '@/features/vehiculos/components/vehicle-form'
import { updateVehicle } from '@/features/vehiculos/actions/actions'

/**
 * Reutiliza el mismo `VehicleForm`/`updateVehicle` de la edición de página
 * completa, solo que dentro de un Modal. `updateVehicle` hace
 * `redirect(/vehiculos/{id})`; cuando este modal se abre desde la propia
 * página de detalle esa redirección apunta a la URL actual y React no
 * resetea el estado de los client components ya montados, por lo que el
 * modal no se cerraría solo — el efecto de abajo lo cierra al detectar que
 * `vehicle.updated_at` cambió mientras estaba abierto.
 */
export function EditVehicleModal({
  open,
  onClose,
  vehicle,
}: {
  open: boolean
  onClose: () => void
  vehicle: Vehicle
}) {
  const prevUpdatedAt = useRef(vehicle.updated_at)

  useEffect(() => {
    if (open && vehicle.updated_at !== prevUpdatedAt.current) {
      toast.success('Vehículo actualizado')
      onClose()
    }
    prevUpdatedAt.current = vehicle.updated_at
  }, [open, vehicle.updated_at, onClose])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Editar · ${vehicle.name}`}
      size="2xl"
    >
      <VehicleForm
        action={updateVehicle.bind(null, vehicle.id)}
        defaults={vehicle}
      />
    </Modal>
  )
}
