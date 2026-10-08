/**
 * Espejo puro de `_vehicle_field_is_set()` (SQL, A5b): si un dato del flujo
 * de vehículos está cargado — no nulo, y si es texto, no en blanco. No
 * resuelve el catálogo de `field_key` válidos (eso es
 * `configuracion/lib/flow-fields.ts`); sólo evalúa si UNO está cargado para
 * UN vehículo. docs/repuestos-y-flujos.md §2.2, §2.3.
 */

/** Las columnas de `vehicle_transport` que algún `field_key` necesita. */
export interface VehicleTransportFacts {
  carrier_company_id: string | null
  origin_port_id: string | null
  destination_port_id: string | null
  container_number: string | null
  booking_reference: string | null
  departed_at: string | null
  eta: string | null
  /** Llegada REAL a Chile (cargada a mano). */
  chile_arrived_at: string | null
  /** Llegada REAL al chapista (cargada a mano). */
  workshop_arrived_at: string | null
}

/** Las columnas de `vehicles` que algún `field_key` necesita. */
export interface VehicleIdentityFacts {
  vin: string | null
  current_lead_id: string | null
}

/**
 * Las dos claves de aduana de un vehículo (H8), **ya decididas por la base**:
 * `vehicle_customs_facts()` las devuelve como las ve quien pregunta
 * (`_vehicle_customs_fact`: sólo quien ve la logística del vehículo recibe un
 * `true`). Acá no se vuelve a derivar «pagada»: es el veredicto de
 * `logistics_customs_tax_status()` sobre la DUI entera.
 */
export interface VehicleCustomsFacts {
  has_dui: boolean
  taxes_paid: boolean
}

function isBlank(text: string | null | undefined): boolean {
  return text == null || text.trim() === ''
}

/**
 * `transport` es `null` cuando el vehículo no tiene fila en `vehicle_transport`
 * (1:1 opcional — un vehículo sin embarque activo nunca tuvo backfill): todo
 * `field_key` de `transport.*` da `false`, igual que la base.
 */
export function isVehicleFieldSet(
  fieldKey: string,
  transport: VehicleTransportFacts | null,
  vehicle: VehicleIdentityFacts,
  /** `null`/ausente = no se leyó (o no se ve): las dos claves de aduana dan `false`, igual que la base. */
  customs?: VehicleCustomsFacts | null,
): boolean {
  switch (fieldKey) {
    case 'transport.carrier':
      return transport?.carrier_company_id != null
    case 'transport.origin_port':
      return transport?.origin_port_id != null
    case 'transport.destination_port':
      return transport?.destination_port_id != null
    case 'transport.container_number':
      return !isBlank(transport?.container_number)
    case 'transport.booking_reference':
      return !isBlank(transport?.booking_reference)
    case 'transport.departed_at':
      return transport?.departed_at != null
    case 'transport.eta':
      return transport?.eta != null
    case 'transport.chile_arrived_at':
      return transport?.chile_arrived_at != null
    case 'transport.workshop_arrived_at':
      return transport?.workshop_arrived_at != null
    case 'vehicle.vin':
      return !isBlank(vehicle.vin)
    case 'vehicle.current_lead':
      return vehicle.current_lead_id != null
    case 'customs.dui':
      return customs?.has_dui === true
    case 'customs.taxes_paid':
      return customs?.taxes_paid === true
    default:
      return false
  }
}
