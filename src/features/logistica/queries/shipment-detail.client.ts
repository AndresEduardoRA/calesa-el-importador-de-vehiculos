import { createClient } from '@/lib/supabase/client'
import type {
  ShipmentDetail,
  ShipmentStatus,
  ShipmentVehicleRow,
} from '../types'

/**
 * Detalle completo de un embarque, para cuando se abre el drawer (fetch on
 * demand, mismo patrón que `vehicle-quotes.client.ts` — el detalle no viaja
 * en el bundle del listado porque incluye la lista de vehículos consolidados
 * y no todos los embarques listados se llegan a abrir). Espeja
 * `queries/shipments.ts` → `getShipmentDetail`, pero vía cliente browser.
 */
export async function fetchShipmentDetail(
  shipmentId: string,
): Promise<ShipmentDetail | null> {
  const supabase = createClient()

  const { data: shipment } = await supabase
    .from('shipments')
    .select(
      'id, reference, carrier_company_id, origin_port_id, destination_port_id, status, departure_at, eta, arrived_at, notes',
    )
    .eq('id', shipmentId)
    .maybeSingle()
  if (!shipment) {
    return null
  }

  const { data: vehiclesRaw } = await supabase
    .from('shipment_vehicles')
    .select(
      'id, vehicle:vehicles(id, lot, name, current_state_id, current_state:vehicle_states!vehicles_current_state_fk(name))',
    )
    .eq('shipment_id', shipmentId)
    .is('removed_at', null)
    .order('added_at', { ascending: true })

  const vehicles: ShipmentVehicleRow[] = (vehiclesRaw ?? []).flatMap((row) => {
    const vehicle = Array.isArray(row.vehicle) ? row.vehicle[0] : row.vehicle
    if (!vehicle) {
      return []
    }
    const state = Array.isArray(vehicle.current_state)
      ? vehicle.current_state[0]
      : vehicle.current_state
    return [
      {
        shipmentVehicleId: row.id,
        vehicleId: vehicle.id,
        lot: vehicle.lot,
        name: vehicle.name,
        currentStateId: vehicle.current_state_id,
        currentStateName: state?.name ?? null,
      },
    ]
  })

  return {
    id: shipment.id,
    reference: shipment.reference,
    carrierCompanyId: shipment.carrier_company_id,
    originPortId: shipment.origin_port_id,
    destinationPortId: shipment.destination_port_id,
    status: shipment.status as ShipmentStatus,
    departureAt: shipment.departure_at,
    eta: shipment.eta,
    arrivedAt: shipment.arrived_at,
    notes: shipment.notes,
    vehicles,
  }
}
