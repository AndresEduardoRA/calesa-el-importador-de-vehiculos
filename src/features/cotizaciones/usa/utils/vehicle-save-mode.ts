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

export type VehicleModalMode =
  'import-create' | 'import-update' | 'manual-create' | 'manual-edit'

/**
 * Qué está haciendo realmente `ScrapedVehicleModal`, para que el copy
 * (título, subtítulo, botón de guardar) salga del modo real y no de un
 * booleano.
 *
 * El mismo formulario cubre cuatro situaciones distintas, y el `isEdit` que
 * había antes colapsaba dos de ellas: confirmar una importación que
 * **actualiza** un vehículo ya existente se anunciaba como "Editar
 * vehículo", sin decir en ningún lado que venía de un scrape.
 *
 * Ojo con el reparto de responsabilidades: esto decide **solo el copy**. La
 * rama create-vs-update del guardado sigue saliendo de
 * `resolveVehicleSaveMode`, para no volver a acoplar lo que se dice con lo
 * que se hace.
 */
export function resolveVehicleModalMode({
  hasScrapedData,
  vehicleId,
}: {
  /** Llegaron datos del proveedor (o sea: esto viene del importador). */
  hasScrapedData: boolean
  vehicleId: string | null | undefined
}): VehicleModalMode {
  const update = resolveVehicleSaveMode(vehicleId) === 'update'
  if (hasScrapedData) {
    return update ? 'import-update' : 'import-create'
  }
  return update ? 'manual-edit' : 'manual-create'
}
