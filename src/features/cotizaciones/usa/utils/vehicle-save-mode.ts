import type { VehicleUpdateFailure } from '@/features/vehiculos/types'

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

/**
 * ¿Hay que MEZCLAR el scrape sobre lo guardado (en vez de sembrar el formulario sólo
 * con el scrape)? Sí cuando llegaron datos del proveedor, el vehículo ya existe y se
 * tiene su fila guardada. Si falta la fila el modal no guarda: pisar a ciegas borraría
 * todo lo que apibara no trae.
 */
export function shouldMergeScrape({
  hasScrapedData,
  vehicleId,
  hasStored,
}: {
  hasScrapedData: boolean
  vehicleId: string | null | undefined
  hasStored: boolean
}): boolean {
  return (
    hasScrapedData &&
    resolveVehicleSaveMode(vehicleId) === 'update' &&
    hasStored
  )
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

export type UpdateFailureAction = 'edit-manual' | 'leave-as-is'

/**
 * Qué salidas ofrece el modal bajo el mensaje de un UPDATE rechazado.
 *
 * Sólo el rechazo de H2 (`phase_keep`: la fase actual pide un dato que el
 * scrape vaciaría) en una **importación que actualiza** las ofrece: «Editar a
 * mano» recarga el formulario con lo que el vehículo ya tiene guardado, y
 * «Dejarlo como está» cierra sin tocar nada. No hay una tercera que salte la
 * guarda: la base decide y la persona elige qué hacer con eso.
 *
 * En `manual-edit` la persona ya está editando a mano ese mismo campo, así que
 * el mensaje solo basta; el resto de los motivos (papelera, otro dueño,
 * bloqueado, lote repetido) no se arreglan desde este formulario.
 */
export function resolveUpdateFailureActions(
  reason: VehicleUpdateFailure | undefined,
  modalMode: VehicleModalMode,
): UpdateFailureAction[] {
  if (reason === 'phase_keep' && modalMode === 'import-update') {
    return ['edit-manual', 'leave-as-is']
  }
  return []
}
