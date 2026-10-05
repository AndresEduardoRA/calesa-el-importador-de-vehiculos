import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type { VehicleSearchPage } from '@/features/vehiculos/types'
import { searchScopedPhaseVehicles } from './scoped-vehicle-search.client'

const PAGE_SIZE = 20

/**
 * Las opciones de «Agregar vehículo» de un embarque: vehículos en una fase **con «Se puede asignar
 * contenedor» encendido** (H9: es la marca que gobierna la referencia de embarque), activa y no
 * final. Lo de «no final» es de la pantalla: un vehículo terminado no recibiría ni las ediciones
 * del transporte del embarque ni «Marcar llegó». Quien decide es la base (el trigger de H9); esto
 * sólo evita ofrecer lo que se va a rechazar.
 */
export async function searchShipmentGroupVehicles(
  query: string,
  offset: number,
  /** Sin `logistics.read.all`: sólo los vehículos propios. Por defecto
   *  recorta (olvidarlo recorta de más, nunca de menos). */
  scoped = true,
): Promise<VehicleSearchPage> {
  const supabase = createClient()
  // Alcance (H11): sin `logistics.read.all`, sólo los vehículos propios.
  if (scoped) {
    return searchScopedPhaseVehicles(
      supabase,
      'allows_container_assignment',
      query,
      offset,
      PAGE_SIZE,
    )
  }
  const clean = query.trim()
  let request = supabase
    .from('vehicles')
    .select(
      'id, lot, name, image_url, current_state:vehicle_states!vehicles_current_state_fk!inner(name, color, is_active, is_final, allows_container_assignment)',
    )
    .is('deleted_at', null)
    .eq('current_state.allows_container_assignment', true)
    .eq('current_state.is_active', true)
    .eq('current_state.is_final', false)
    .order('name')
    .order('id')
    .range(offset, offset + PAGE_SIZE)

  if (clean) {
    const pattern = quoteFilterValue(`%${escapeLikePattern(clean)}%`)
    request = request.or(`name.ilike.${pattern},lot.ilike.${pattern}`)
  }

  const { data, error } = await request
  if (error) {
    throw error
  }

  const rows = data ?? []
  return {
    items: rows.slice(0, PAGE_SIZE).map((row) => {
      const state = Array.isArray(row.current_state)
        ? row.current_state[0]
        : row.current_state
      return {
        id: row.id,
        lot: row.lot,
        name: row.name,
        image_url: row.image_url,
        current_state_name: state?.name ?? null,
        current_state_color: state?.color ?? null,
      }
    }),
    hasMore: rows.length > PAGE_SIZE,
  }
}

/**
 * La referencia de embarque que el vehículo ya tiene, para avisar antes de pasarlo de un embarque
 * a otro. `null` si no tiene o no se ve.
 */
export async function fetchVehicleShipmentReference(
  vehicleId: string,
): Promise<string | null> {
  const supabase = createClient()
  const { data } = await supabase
    .from('vehicle_transport')
    .select('booking_reference')
    .eq('vehicle_id', vehicleId)
    .maybeSingle()
  const ref = data?.booking_reference?.trim()
  return ref ? ref : null
}
