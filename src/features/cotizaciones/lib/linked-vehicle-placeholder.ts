/**
 * Qué mostrar donde va el vehículo enlazado de una cotización VIVA cuando el
 * vínculo existe —la FK no es `null`— pero el vehículo no llega.
 *
 * Con la papelera eso deja de ser imposible: una cotización China con unidad
 * de Oficina tiene dos anclas, y si el modelo del catálogo se va a la papelera
 * la cotización se queda viva anclada a la unidad (regla de la ancla propia,
 * docs/papelera-vehiculos.md §2.1). Su `catalog_vehicle_id` sigue puesto, y el
 * embed `catalog:catalog_vehicles(...)` vuelve `null` porque la RLS esconde la
 * fila. Lo mismo al revés con `office_vehicle_id`. Sin placeholder, la
 * pantalla muestra un hueco sin explicación (§1.4, punto 4).
 *
 * No es un filtro: la cotización está viva y se sigue mostrando. Es un
 * rótulo. A admin/owner, que pueden restaurarlo, se les dice dónde está; al
 * resto, sólo que no está disponible.
 *
 * Puro: sin I/O ni React.
 */

export function unavailableLinkedVehicleLabel(seesTrash: boolean): string {
  return seesTrash ? 'Vehículo en la papelera' : 'Vehículo no disponible'
}

/**
 * El nombre del vehículo enlazado; el placeholder si el vínculo existe y el
 * vehículo no llegó; `null` si la cotización no tiene ese vínculo.
 */
export function linkedVehicleName(
  linkedId: string | null,
  name: string | null | undefined,
  seesTrash: boolean,
): string | null {
  if (name != null) {
    return name
  }
  return linkedId != null ? unavailableLinkedVehicleLabel(seesTrash) : null
}
