/**
 * Catálogo de `field_key` del flujo de vehículos, fijo por código — espejo de
 * `_vehicle_state_requirement_fields()` (SQL). Agregar una clave es código
 * (una rama en `_vehicle_field_is_set()`, una fila acá, una migración), no
 * una fila de datos. `vehicle-state-requirement-kind.sql-parity.test.ts`
 * fija que las dos listas coincidan exactamente.
 *
 * docs/repuestos-y-flujos.md §2.3.
 */
export interface FlowField {
  fieldKey: string
  label: string
}

export const FLOW_FIELDS: FlowField[] = [
  { fieldKey: 'transport.carrier', label: 'Naviera' },
  { fieldKey: 'transport.origin_port', label: 'Puerto de origen' },
  { fieldKey: 'transport.destination_port', label: 'Puerto de destino' },
  { fieldKey: 'transport.container_number', label: 'Contenedor' },
  { fieldKey: 'transport.booking_reference', label: 'Booking / BL' },
  { fieldKey: 'transport.departed_at', label: 'Fecha de salida' },
  { fieldKey: 'transport.eta', label: 'Llegada estimada' },
  { fieldKey: 'vehicle.vin', label: 'VIN' },
  { fieldKey: 'vehicle.current_lead', label: 'Cliente vinculado' },
]

const LABEL_BY_FIELD_KEY = new Map(
  FLOW_FIELDS.map((f) => [f.fieldKey, f.label]),
)

/** Lookup con caída al propio `field_key`: una clave nueva llega por
 *  migración junto con su rama de evaluador y tiene que verse aunque nadie
 *  haya pasado todavía por acá a traducirla (mismo idioma que `moduleLabel`
 *  de `roles-ui.ts`). */
export function flowFieldLabel(fieldKey: string): string {
  return LABEL_BY_FIELD_KEY.get(fieldKey) ?? fieldKey
}
