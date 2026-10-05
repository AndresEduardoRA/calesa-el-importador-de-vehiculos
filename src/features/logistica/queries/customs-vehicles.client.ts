import { createClient } from '@/lib/supabase/client'

/**
 * Ids de vehículos activos en CUALQUIER declaración aduanera (no solo la que
 * se está editando) — para excluirlos del buscador al asignar uno nuevo.
 * Mismo criterio que tenía el embarque (antes de ser un grupo por referencia): el índice único
 * parcial `customs_declaration_vehicles_active_vehicle_uq` es la garantía
 * real, esto es solo para no ofrecerlo en la lista.
 */
export async function fetchActiveCustomsVehicleIds(): Promise<Set<string>> {
  const supabase = createClient()
  const { data } = await supabase
    .from('customs_declaration_vehicles')
    .select('vehicle_id')
    .is('removed_at', null)
  return new Set((data ?? []).map((r) => r.vehicle_id))
}
