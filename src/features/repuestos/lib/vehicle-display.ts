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
 *  · `china` (C6, docs/flujos-por-origen.md §3.1): el proyecto está vinculado a una
 *    **unidad China**. Una unidad no va a la papelera ni se purga (el vínculo es
 *    `RESTRICT`) y quien lee el proyecto lee su unidad (política aditiva, §3.6), así
 *    que no hay un «no disponible» para ella: se muestra la foto copiada al vincular
 *    (el rótulo, con su lugar en la venta) y el VIN de hoy si la consulta lo trajo (el
 *    detalle; las hojas usan el de la foto).
 *
 * Puro: la query le pasa lo que leyó (por la RLS de quien mira), nada más.
 */

export type VehicleDisplayMode =
  'live' | 'unavailable' | 'external' | 'loose_sale' | 'china'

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
  /** La unidad China vinculada (C6): excluyente con `vehicleId`. Sin dato, el proyecto no tiene unidad. */
  chinaUnitId?: string | null
  /** La foto copiada al vincular (o el dato, si es externo). */
  vehicleLabel: string
  vin: string | null
}

export interface LiveVehicle {
  name: string
  lot: string
  vin: string | null
}

/**
 * La unidad China vinculada, tal como se lee hoy (C6): su VIN. **El rótulo no se vuelve a leer**:
 * «Modelo · Unidad 2 de 3» se calcula con las hermanas de la venta, que quien sólo lee repuestos no
 * ve (la política aditiva abre la unidad vinculada y ninguna otra), así que la foto copiada al
 * vincular —que lo lleva— es el rótulo. El VIN sí cambia: se carga después de crear el proyecto.
 */
export interface LiveUnit {
  vin: string | null
}

export function resolveVehicleDisplay(
  project: ProjectVehicleFacts,
  live: LiveVehicle | null | undefined,
  liveUnit?: LiveUnit | null,
): VehicleDisplay {
  if (project.kind === 'loose_sale') {
    return { mode: 'loose_sale', label: LOOSE_SALE_LABEL, lot: null, vin: null }
  }
  if (project.chinaUnitId != null) {
    return {
      mode: 'china',
      label: project.vehicleLabel,
      lot: null,
      vin: liveUnit?.vin ?? project.vin,
    }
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
