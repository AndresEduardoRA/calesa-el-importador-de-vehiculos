import type { VehicleTransport } from '@/types/database'

type TransportFields = Pick<
  VehicleTransport,
  | 'carrier_company_id'
  | 'origin_port_id'
  | 'destination_port_id'
  | 'container_number'
  | 'booking_reference'
  | 'departed_at'
  | 'eta'
  | 'notes'
>

/**
 * ¿La tarjeta «Transporte» tiene algo que mostrar? Una fila de
 * `vehicle_transport` puede existir con todo vacío (se abrió el formulario y se
 * guardó sin completar nada): eso es lo mismo que no tener fila. La ficha USA abre
 * la tarjeta desplegada sólo si hay datos (docs/flujos-por-origen.md §5.3): una
 * tarjeta abierta con un «Sin datos» no le dice nada a nadie.
 */
export function hasTransportData(
  transport: TransportFields | null | undefined,
): boolean {
  if (!transport) {
    return false
  }
  return [
    transport.carrier_company_id,
    transport.origin_port_id,
    transport.destination_port_id,
    transport.container_number,
    transport.booking_reference,
    transport.departed_at,
    transport.eta,
    transport.notes,
  ].some((v) => v != null && String(v).trim() !== '')
}
