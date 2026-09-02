'use client'

import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { Vehicle } from '@/types/database'
import { ScrapedVehicleModal } from '@/features/cotizaciones/usa/components/quote/scraped-vehicle-modal'
import { vehicleToFormDefaults } from '@/features/vehiculos/lib/vehicle-form-defaults'

/**
 * Reutiliza el mismo `ScrapedVehicleModal` del cotizador USA (modo
 * `'manual-edit'`: sin `data`, con `vehicleId`) en vez de un formulario
 * propio — guarda con `updateVehicleFromForm`, la misma action que ya usa el
 * cotizador para editar un vehículo vinculado.
 *
 * `updateVehicleFromForm` no navega: revalida y devuelve el resultado. Por
 * eso el modal cierra por su cuenta al guardar y se queda donde está — el
 * detalle conserva su tab, el drawer del listado sigue abierto sobre sus
 * filtros, y el cotizador no pierde el wizard a medio llenar.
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

  if (!open) {
    return null
  }

  return (
    <ScrapedVehicleModal
      lot={vehicle.lot}
      vehicleId={vehicle.id}
      editDefaults={vehicleToFormDefaults(vehicle)}
      onSave={() => {
        toast.success('Vehículo actualizado')
        onClose()
        router.refresh()
      }}
      onClose={onClose}
    />
  )
}
