/**
 * Catálogos de `field_key` de los tres flujos, fijos por código — espejos de
 * `_vehicle_state_requirement_fields()`, `_part_state_requirement_fields()` y
 * `_china_unit_state_requirement_fields()` (SQL). Agregar una clave es código (una rama en el evaluador SQL, una fila
 * acá, una migración), no una fila de datos.
 * `vehicle-state-requirement-kind.sql-parity.test.ts` y
 * `part-flow-config.sql-parity.test.ts` fijan que cada lista coincida
 * exactamente con su función.
 *
 * Las claves llevan prefijo de origen (§2.3) y los dos vocabularios no se
 * pisan: `transport.*`, `vehicle.*`, `customs.*` y `bodywork.*` son de vehículos; `item.*` es de repuestos
 * (y `project.*` desde B5/B7). Por eso `flowFieldLabel` puede resolver las de los dos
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
  // Las dos llegadas REALES (fechas cargadas a mano en la tarjeta «Transporte»; no la llegada
  // estimada ni la fecha en que el vehículo entró a una fase).
  { fieldKey: 'transport.chile_arrived_at', label: 'Llegada a Chile' },
  { fieldKey: 'transport.workshop_arrived_at', label: 'Llegada al chapista' },
  { fieldKey: 'vehicle.vin', label: 'VIN' },
  { fieldKey: 'vehicle.current_lead', label: 'Cliente vinculado' },
  // H8: las dos claves de aduana. Se cumplen leyendo la declaración (`_vehicle_customs_fact`):
  // «Tiene DUI» = activo en una declaración con número; «Tributos pagados» = su DUI pagada entera.
  { fieldKey: 'customs.dui', label: 'Tiene DUI' },
  { fieldKey: 'customs.taxes_paid', label: 'Tributos pagados' },
  // Paso 3b de chapería (20261008140000): se cumplen leyendo la chapería del vehículo
  // (`_vehicle_bodywork_fact`). «Chapería pagada (umbral)» es la única que toma un umbral por
  // requisito: cada fase que la pide dice su propio % (`FLOW_THRESHOLD_FIELD_KEYS`).
  { fieldKey: 'bodywork.budget', label: 'Presupuesto de chapería' },
  { fieldKey: 'bodywork.shop', label: 'Chapista' },
  { fieldKey: 'bodywork.threshold_paid', label: 'Chapería pagada (umbral)' },
]

/**
 * Las claves de `FLOW_FIELDS` que toman un umbral (%) por requisito: espejo de
 * `_vehicle_state_requirement_threshold_fields()` (SQL, 20261008140000), que
 * `chaperia-requisito.sql-parity.test.ts` fija. Una clave de acá se pide con su % (el alta lo
 * exige: trigger de forma y `add_state_requirement`); una que no está, sin él.
 */
export const FLOW_THRESHOLD_FIELD_KEYS: ReadonlySet<string> = new Set([
  'bodywork.threshold_paid',
])

export function fieldTakesThreshold(fieldKey: string | null): boolean {
  return fieldKey != null && FLOW_THRESHOLD_FIELD_KEYS.has(fieldKey)
}

/**
 * El umbral que se tipeó, si es válido: mayor que 0 y hasta 100 (lo mismo que exige la base),
 * redondeado a dos decimales como lo guarda `threshold_pct numeric(5,2)`. `null` = no sirve.
 */
export function parseThresholdPct(text: string): number | null {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') {
    return null
  }
  const value = Math.round(Number(trimmed) * 100) / 100
  return Number.isFinite(value) && value > 0 && value <= 100 ? value : null
}

/** Un umbral para mostrar: «50», «50,5». */
export function formatThresholdPct(pct: number): string {
  return pct.toLocaleString('es', { maximumFractionDigits: 2 })
}

/**
 * Datos evaluables del flujo de repuestos: las 14 claves `item.*` de §2.3 y
 * `project.vehicle_arrived` (B5) y `project.client_paid` (B7), cada una con su rama en
 * `_part_item_field_is_set()`. Nació vacío en B2a, a propósito
 * (docs/DECISIONES.md, B2a: con la función de catálogo vacía el trigger de la
 * base rechaza todo requisito de dato, así que nadie podía cargar uno que nada
 * evaluara) y se llenó en B3b, en la misma migración que el evaluador.
 * `project.client_paid` entró con B7, junto con `part_project_payments`: una clave que
 * depende de algo que todavía no existe no se ofrece. Su etiqueta es lo único que llega al
 * mensaje de un movimiento rechazado: nunca un monto.
 */
export const PART_FLOW_FIELDS: FlowField[] = [
  { fieldKey: 'item.supplier', label: 'Proveedor' },
  { fieldKey: 'item.courier', label: 'Transportista' },
  { fieldKey: 'item.carrier', label: 'Naviera' },
  { fieldKey: 'item.workshop', label: 'Taller' },
  { fieldKey: 'item.us_warehouse', label: 'Bodega EEUU' },
  { fieldKey: 'item.tracking_number', label: 'Tracking' },
  { fieldKey: 'item.container_number', label: 'Contenedor' },
  { fieldKey: 'item.transport_mode', label: 'Vía' },
  { fieldKey: 'item.origin_port', label: 'Puerto de origen' },
  { fieldKey: 'item.destination_port', label: 'Puerto de destino' },
  { fieldKey: 'item.departed_at', label: 'Fecha de salida' },
  { fieldKey: 'item.eta', label: 'Llegada estimada' },
  { fieldKey: 'item.workshop_arrived_at', label: 'Llegada a taller' },
  { fieldKey: 'item.price', label: 'Precio al cliente' },
  { fieldKey: 'project.vehicle_arrived', label: 'Llegó el vehículo' },
  { fieldKey: 'project.client_paid', label: 'El cliente pagó' },
]

/**
 * Datos evaluables del flujo China: las ocho claves `unit.*` —el VIN y las siete columnas de
 * `china_unit_transport`, con las mismas etiquetas que `transport.*` de USA—, cada una con su
 * rama en `_china_unit_field_is_set()`. Nació vacío en C1, a propósito (docs/DECISIONES.md,
 * C1: con el catálogo de la base vacío el trigger rechaza todo requisito de dato, así que
 * nadie podía cargar uno que nada evaluara) y se llenó en C2, en la misma migración que el
 * evaluador y que `china_units`. No hay `unit.client_*`: el cliente es obligatorio desde el
 * alta y su celular es sensible. `china-flow-config.sql-parity.test.ts` fija que la lista
 * coincida exactamente con `_china_unit_state_requirement_fields()`.
 */
export const CHINA_FLOW_FIELDS: FlowField[] = [
  { fieldKey: 'unit.vin', label: 'VIN' },
  { fieldKey: 'unit.carrier', label: 'Naviera' },
  { fieldKey: 'unit.origin_port', label: 'Puerto de origen' },
  { fieldKey: 'unit.destination_port', label: 'Puerto de destino' },
  { fieldKey: 'unit.container_number', label: 'Contenedor' },
  { fieldKey: 'unit.booking_reference', label: 'Booking / BL' },
  { fieldKey: 'unit.departed_at', label: 'Fecha de salida' },
  { fieldKey: 'unit.eta', label: 'Llegada estimada' },
]

const LABEL_BY_FIELD_KEY = new Map(
  [...FLOW_FIELDS, ...PART_FLOW_FIELDS, ...CHINA_FLOW_FIELDS].map((f) => [
    f.fieldKey,
    f.label,
  ]),
)

/** Lookup con caída al propio `field_key`: una clave nueva llega por
 *  migración junto con su rama de evaluador y tiene que verse aunque nadie
 *  haya pasado todavía por acá a traducirla (mismo idioma que `moduleLabel`
 *  de `roles-ui.ts`). Sirve a los dos flujos: sus prefijos no se pisan. */
export function flowFieldLabel(fieldKey: string): string {
  return LABEL_BY_FIELD_KEY.get(fieldKey) ?? fieldKey
}
