/**
 * Copart no tiene un único estado: el lote tiene un estado de ciclo (uno solo,
 * `sale_status`) y modalidades de venta que pueden coexistir (`sale_flags`).
 *
 * Compartido por el formulario de vehículo y el panel de filtros de inventario
 * para que ambos hablen exactamente de los mismos valores.
 */

export const SALE_STATUS_OPTIONS = [
  { value: 'FUTURE', label: 'Futura' },
  { value: 'PRE_BID', label: 'Puja preliminar' },
  { value: 'LIVE', label: 'En subasta' },
  { value: 'SOLD', label: 'Vendida' },
  { value: 'NO_SALE', label: 'No vendida' },
  { value: 'PENDING', label: 'Pendiente de aprobación' },
  { value: 'CANCELLED', label: 'Cancelada' },
  { value: 'UNKNOWN', label: 'Desconocido' },
] as const

export const SALE_FLAG_OPTIONS = [
  { value: 'BUY_NOW', label: 'Compra inmediata' },
  { value: 'PRE_BID_OPEN', label: 'Puja preliminar abierta' },
  { value: 'HAS_RESERVE', label: 'Con reserva' },
  { value: 'PURE_SALE', label: 'Sin reserva' },
] as const

/** Valores aceptados en `sale_flags` (validación de formularios y filtros). */
export const SALE_FLAG_VALUES: readonly string[] = SALE_FLAG_OPTIONS.map(
  (o) => o.value,
)
