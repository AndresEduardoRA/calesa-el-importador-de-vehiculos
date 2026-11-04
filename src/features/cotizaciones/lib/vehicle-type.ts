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
