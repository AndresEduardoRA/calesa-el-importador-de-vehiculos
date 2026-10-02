/**
 * Cómo se muestra el vehículo de un proyecto (docs/repuestos-y-flujos.md §6.1,
 * §7): **datos vivos mientras se pueda leer el vehículo, la foto cuando no**.
 *
 *  · `external`: el proyecto no tiene vehículo vinculado (un externo, o uno cuyo
 *    vehículo se purgó y la FK pasó a NULL): la etiqueta y el VIN **son** el dato.
 *  · `live`: el vehículo vinculado se puede leer: se muestran su nombre, su lote
 *    y su VIN de hoy (la foto del proyecto puede estar desactualizada).
 *  · `unavailable`: hay vínculo pero el vehículo no se puede leer (está en la
 *    papelera, o quien mira no tiene acceso): «Vehículo no disponible», con la
 *    foto (`vehicle_label`, `vin`). El proyecto **no se esconde**: tiene plata
 *    pagada y piezas en tránsito.
 *
 * Puro: la query le pasa lo que leyó (por la RLS de quien mira), nada más.
 */

export type VehicleDisplayMode = 'live' | 'unavailable' | 'external'

export interface VehicleDisplay {
  mode: VehicleDisplayMode
  label: string
  /** Sólo el lote del vehículo vivo; la foto lo lleva dentro de la etiqueta. */
  lot: string | null
  vin: string | null
}

export interface ProjectVehicleFacts {
  vehicleId: string | null
  /** La foto copiada al vincular (o el dato, si es externo). */
  vehicleLabel: string
  vin: string | null
}

export interface LiveVehicle {
  name: string
  lot: string
  vin: string | null
}

export function resolveVehicleDisplay(
  project: ProjectVehicleFacts,
  live: LiveVehicle | null | undefined,
): VehicleDisplay {
  if (project.vehicleId == null) {
    return {
      mode: 'external',
      label: project.vehicleLabel,
      lot: null,
      vin: project.vin,
    }
  }
  if (live) {
    return {
      mode: 'live',
      label: live.name,
      lot: live.lot,
      vin: live.vin ?? project.vin,
    }
  }
  return {
    mode: 'unavailable',
    label: project.vehicleLabel,
    lot: null,
    vin: project.vin,
  }
}
