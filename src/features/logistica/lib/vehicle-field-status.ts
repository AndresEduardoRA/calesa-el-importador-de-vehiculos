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

/**
 * Las tres claves de chapería de un vehículo (paso 3b), **ya decididas por la base**:
 * `vehicle_bodywork_facts()` las devuelve como las ve quien pregunta (`_vehicle_bodywork_fact`,
 * sin oráculo). `threshold_met` trae el bit de «Chapería pagada (umbral)» por cada umbral
 * configurado en alguna fase, con la clave como la escribe Postgres (`numeric(5,2)`: «50.00»). Acá
 * no se vuelve a calcular el % pagado: un umbral que no está en el mapa da `false`, como la base.
 */
export interface VehicleBodyworkFacts {
  has_budget: boolean
  has_shop: boolean
  threshold_met: Record<string, boolean>
}

/** La clave de `threshold_met` para un umbral: `numeric(5,2)` como texto (50 → «50.00»). */
export function bodyworkThresholdKey(pct: number): string {
  return pct.toFixed(2)
}

/**
 * «¿Este dato está cargado para ESTE vehículo?». El segundo argumento es el umbral del requisito
 * (`threshold_pct`): sólo lo usa la clave que lo toma, y sin él no se cumple (como la base).
 */
export type VehicleFieldPredicate = (
  fieldKey: string,
  thresholdPct?: number | null,
) => boolean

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
  /** `null`/ausente = no se leyó (o no se ve): las tres claves de chapería dan `false`, igual que la base. */
  bodywork?: VehicleBodyworkFacts | null,
  /** El umbral del requisito (`threshold_pct`); sólo lo usa `bodywork.threshold_paid`. */
  thresholdPct?: number | null,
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
    case 'bodywork.budget':
      return bodywork?.has_budget === true
    case 'bodywork.shop':
      return bodywork?.has_shop === true
    case 'bodywork.threshold_paid':
      return (
        thresholdPct != null &&
        bodywork?.threshold_met[bodyworkThresholdKey(thresholdPct)] === true
      )
    default:
      return false
  }
}
