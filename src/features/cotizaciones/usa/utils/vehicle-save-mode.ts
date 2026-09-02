export type VehicleSaveMode = 'create' | 'update'

/**
 * Decide si `ScrapedVehicleModal` debe crear un vehículo nuevo o actualizar
 * uno ya existente: hay vehículo existente (id resuelto por `checkExisting`
 * o por la edición de un vehículo ya vinculado) si y solo si `vehicleId` es
 * un string no vacío.
 */
export function resolveVehicleSaveMode(
  vehicleId: string | null | undefined,
): VehicleSaveMode {
  return vehicleId ? 'update' : 'create'
}
