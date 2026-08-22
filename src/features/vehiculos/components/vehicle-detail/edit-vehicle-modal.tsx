'use client'

import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import type { Vehicle } from '@/types/database'
import { VehicleForm } from '@/features/vehiculos/components/vehicle-form'
import { updateVehicle } from '@/features/vehiculos/actions/actions'

/**
 * Reutiliza el mismo `VehicleForm`/`updateVehicle` de la edición de página
 * completa, solo que dentro de un Modal.
 *
 * `updateVehicle` no navega: revalida y devuelve el resultado. Por eso el
 * modal cierra por su cuenta al guardar y se queda donde está — el detalle
 * conserva su tab, el drawer del listado sigue abierto sobre sus filtros, y el
 * cotizador no pierde el wizard a medio llenar.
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
  const router = useRouter()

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
        onSuccess={() => {
          toast.success('Vehículo actualizado')
          onClose()
          router.refresh()
        }}
        onCancel={onClose}
      />
    </Modal>
  )
}
