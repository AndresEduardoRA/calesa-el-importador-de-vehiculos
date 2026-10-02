/**
 * Catálogos de `field_key` de los dos flujos, fijos por código — espejos de
 * `_vehicle_state_requirement_fields()` y `_part_state_requirement_fields()`
 * (SQL). Agregar una clave es código (una rama en el evaluador SQL, una fila
 * acá, una migración), no una fila de datos.
 * `vehicle-state-requirement-kind.sql-parity.test.ts` y
 * `part-flow-config.sql-parity.test.ts` fijan que cada lista coincida
 * exactamente con su función.
 *
 * Las claves llevan prefijo de origen (§2.3) y los dos vocabularios no se
 * pisan: `transport.*` y `vehicle.*` son de vehículos; `item.*` y `project.*`
 * serán de repuestos. Por eso `flowFieldLabel` puede resolver las de los dos
 * flujos con un solo lookup, y el test de paridad exige que no se solapen.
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

/**
 * Datos evaluables del flujo de repuestos. **Nace vacío en B2a, a propósito**
 * (docs/DECISIONES.md, B2a): cada clave necesita su evaluador,
 * `_part_item_field_is_set()`, y éste necesita `part_items`, que nació en B3a
 * (el evaluador es B3b y por eso sigue vacío). Con la función de catálogo
 * vacía, el trigger de la base rechaza todo requisito de dato de repuestos, así
 * que nadie puede cargar uno que nada evalúe. B3b agrega acá y en SQL, en la
 * misma migración que el evaluador, las claves `item.*` de §2.3; `project.vehicle_arrived` entra con B5 y
 * `project.client_paid` con B7.
 */
export const PART_FLOW_FIELDS: FlowField[] = []

const LABEL_BY_FIELD_KEY = new Map(
  [...FLOW_FIELDS, ...PART_FLOW_FIELDS].map((f) => [f.fieldKey, f.label]),
)

/** Lookup con caída al propio `field_key`: una clave nueva llega por
 *  migración junto con su rama de evaluador y tiene que verse aunque nadie
 *  haya pasado todavía por acá a traducirla (mismo idioma que `moduleLabel`
 *  de `roles-ui.ts`). Sirve a los dos flujos: sus prefijos no se pisan. */
export function flowFieldLabel(fieldKey: string): string {
  return LABEL_BY_FIELD_KEY.get(fieldKey) ?? fieldKey
}
