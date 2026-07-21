'use client'

import { Modal } from '@/components/ui/modal'
import type { Vehicle } from '@/types/database'
import { VehicleForm } from '@/features/vehiculos/components/vehicle-form'
import { updateVehicle } from '@/features/vehiculos/actions/actions'

/**
 * Reutiliza el mismo `VehicleForm`/`updateVehicle` de la edición de página
 * completa, solo que dentro de un Modal. Al guardar, `updateVehicle` hace
 * `redirect(/vehiculos/{id})` (comportamiento existente, sin cambios).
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
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Editar · ${vehicle.name}`}
      size="lg"
    >
      <VehicleForm
        action={updateVehicle.bind(null, vehicle.id)}
        defaults={vehicle}
      />
    </Modal>
  )
}
