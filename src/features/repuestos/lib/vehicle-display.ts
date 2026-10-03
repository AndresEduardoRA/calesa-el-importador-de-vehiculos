/**
 * Cómo se muestra el vehículo de un proyecto (docs/repuestos-y-flujos.md §6.1,
 * §7): **datos vivos mientras se pueda leer el vehículo, la foto cuando no**.
 *
 *  · `external`: el proyecto no tiene vehículo vinculado (un externo, o uno cuyo
 *    vehículo se purgó y la FK pasó a NULL): la etiqueta y el VIN **son** el dato.
 *  · `live`: el vehículo vinculado se puede leer: se muestran su nombre, su lote
 *    y su VIN de hoy (la foto del proyecto puede estar desactualizada).
 *  · `loose_sale` (B8): el proyecto es una **venta suelta** —un sobrante que se
 *    vendió a otra persona—: no tiene vehículo, y las pantallas dicen «Venta
 *    suelta» en vez del vehículo, con el cliente al lado.
 *  · `unavailable`: hay vínculo pero el vehículo no se puede leer (está en la
 *    papelera, o quien mira no tiene acceso): «Vehículo no disponible», con la
 *    foto (`vehicle_label`, `vin`). El proyecto **no se esconde**: tiene plata
 *    pagada y piezas en tránsito.
 *
 * Puro: la query le pasa lo que leyó (por la RLS de quien mira), nada más.
 */

export type VehicleDisplayMode =
  'live' | 'unavailable' | 'external' | 'loose_sale'

/** El tipo de un proyecto (`part_projects.kind`, B8): un vehículo, o una venta suelta sin vehículo. */
export type ProjectKind = 'vehicle' | 'loose_sale'

/** Lo que las pantallas dicen en vez del vehículo cuando el proyecto es una venta suelta. */
export const LOOSE_SALE_LABEL = 'Venta suelta'

/** El `kind` de la base como `ProjectKind`; cualquier otra cosa es un vehículo (el default). */
export function projectKindOf(raw: string | null | undefined): ProjectKind {
  return raw === 'loose_sale' ? 'loose_sale' : 'vehicle'
}

export interface VehicleDisplay {
  mode: VehicleDisplayMode
  label: string
  /** Sólo el lote del vehículo vivo; la foto lo lleva dentro de la etiqueta. */
  lot: string | null
  vin: string | null
}

export interface ProjectVehicleFacts {
  /** `loose_sale` = un proyecto SIN vehículo: se muestra «Venta suelta» (B8). Sin dato, un vehículo. */
  kind?: ProjectKind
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
  if (project.kind === 'loose_sale') {
    return { mode: 'loose_sale', label: LOOSE_SALE_LABEL, lot: null, vin: null }
  }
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
