import { createClient } from '@/lib/supabase/client'

/**
 * Ids de vehículos activos en CUALQUIER embarque (no solo el que se está
 * editando) — para excluirlos del buscador al asignar uno nuevo. Se pide
 * fresco cada vez que se abre el buscador (no se bundlea con el detalle del
 * embarque) para minimizar la ventana de carrera con otro admin asignando el
 * mismo vehículo en simultáneo; el índice único parcial
 * `shipment_vehicles_active_vehicle_uq` es la garantía real, esto es solo
 * para no ofrecerlo en la lista y dar un error más claro que la violación
 * cruda de esa constraint.
 */
export async function fetchActiveShipmentVehicleIds(): Promise<Set<string>> {
  const supabase = createClient()
  const { data } = await supabase
    .from('shipment_vehicles')
    .select('vehicle_id')
    .is('removed_at', null)
  return new Set((data ?? []).map((r) => r.vehicle_id))
}
