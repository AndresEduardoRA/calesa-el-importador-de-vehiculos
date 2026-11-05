import type { VehicleType } from '@/features/cotizaciones/usa/types'

/**
 * El tipo de vehículo de una cotización con póliza (USA y Compra dealer USA):
 * qué pills se ofrecen y qué enciende o apaga cada tipo. Una sola fuente, para
 * que las dos pantallas no puedan divergir.
 *
 * Se guarda como `constants_snapshot.vehicle_type` (no hay columna, tampoco en
 * dealer: README de `cotizaciones`). Puro, sin I/O ni React.
 */

/** Las pills, en el orden en que se muestran. */
export const VEHICLE_TYPE_OPTIONS: readonly {
  key: VehicleType
  label: string
}[] = [
  { key: 'moto', label: 'Moto' },
  { key: 'auto', label: 'Auto Gasolina' },
  { key: 'usa_chile', label: 'USA → Chile' },
  { key: 'hybrid', label: 'Híbrido / Eléctrico' },
]

/** ¿Es uno de los cuatro tipos? Para validar lo que llega de una URL o del snapshot. */
export function isVehicleType(value: unknown): value is VehicleType {
  return VEHICLE_TYPE_OPTIONS.some((o) => o.key === value)
}

export interface VehicleTypeRules {
  /** La documentación de ingreso sólo cuenta en Auto Gasolina e Híbrido / Eléctrico. */
  hasDocumentation: boolean
  /** El export híbrido / eléctrico sólo cuenta en Híbrido / Eléctrico. */
  hasHybridExport: boolean
  /** USA → Chile no nacionaliza: sin valor tabla, factor DP, impuestos ni póliza. */
  isUsaChile: boolean
  /** Moto usa su propia tabla de depreciación (`usa_moto`). */
  isMoto: boolean
  /** La póliza (y el despacho) cuenta en todo menos USA → Chile. */
  hasPolicy: boolean
}

/** Lo que cada tipo enciende o apaga. `null` (una cotización USA vieja sin tipo)
 * da lo mismo que USA siempre dio: sin documentación ni export, con póliza. */
export function vehicleTypeRules(
  type: VehicleType | null | undefined,
): VehicleTypeRules {
  return {
    hasDocumentation: type === 'auto' || type === 'hybrid',
    hasHybridExport: type === 'hybrid',
    isUsaChile: type === 'usa_chile',
    isMoto: type === 'moto',
    hasPolicy: type !== 'usa_chile',
  }
}

/**
 * Lo que USA → Chile guarda en 0 (no nacionaliza: sin factor DP, GA/IVA/ICE ni
 * póliza) y que existe con el mismo nombre en el estado de USA, en el de dealer y
 * en `constants_snapshot`. El prefill de «Cotizar de nuevo» y Editar **no lo
 * lleva**: lo guardado en 0 no es lo que el asesor eligió, es lo que el tipo
 * apagó. Sin él, el cotizador toma la fórmula de la propia cotización (al
 * editar) o la publicada (al recotizar), y pasada a otro tipo sale cotizada
 * completa. Mientras siga en USA → Chile el motor lo vuelve a poner en 0: los
 * mismos montos. El valor tabla no está acá porque se llama distinto en cada
 * cotizador (`fob_or_msrp` / `table_value`): ver `TABLE_VALUE_INPUT_KEY`.
 */
export const USA_CHILE_ZEROED_FIELDS = [
  'gasoline_dp_factor',
  'ga_percent',
  'iva_percent',
  'ice_percent',
  'policy_garage_invoice',
  'policy_agencia',
  'policy_gas_and_sao',
  'policy_sales_invoice',
  'policy_storage',
] as const

/**
 * El valor tabla que el asesor cargó en una USA → Chile. La columna
 * (`fob_or_msrp`) queda en 0 porque el total no lo usa; la clave lo guarda en
 * `constants_snapshot` para que no se pierda al pasar la cotización a otro tipo.
 * Sólo existe con USA → Chile y con valor > 0 (en los demás tipos el valor tabla
 * ya está en la columna). Sin migración, como `vehicle_type`.
 */
export const TABLE_VALUE_INPUT_KEY = 'table_value_input'

/** El valor tabla de entrada de un snapshot, o `undefined` si no lo trae (una cotización anterior). */
export function storedTableValueInput(
  snapshot: Record<string, unknown> | null | undefined,
): number | undefined {
  const v = snapshot?.[TABLE_VALUE_INPUT_KEY]
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined
}

/** ¿Se guarda el valor tabla de entrada? Sólo en USA → Chile y si es un número > 0. */
export function tableValueInputToStore(
  type: VehicleType | string | null | undefined,
  tableValue: number | null | undefined,
): number | undefined {
  return type === 'usa_chile' &&
    typeof tableValue === 'number' &&
    Number.isFinite(tableValue) &&
    tableValue > 0
    ? tableValue
    : undefined
}
