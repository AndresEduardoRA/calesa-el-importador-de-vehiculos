import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type { VehicleSearchPage } from '@/features/vehiculos/types'
import { searchScopedPhaseVehicles } from './scoped-vehicle-search.client'

const LOGISTICS_VEHICLE_SEARCH_PAGE_SIZE = 20

/**
 * Opciones para asignar a un embarque o declaración: sólo vehículos cuya fase
 * actual pertenece a la cadena logística activa. La composición sigue
 * validándose en las actions; este filtro evita ofrecer inventario reservado,
 * entregado o todavía en subasta dentro de una operación logística.
 */
export async function searchLogisticsVehicles(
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
      'is_logistics_phase',
      query,
      offset,
      LOGISTICS_VEHICLE_SEARCH_PAGE_SIZE,
    )
  }
  const clean = query.trim()
  let request = supabase
    .from('vehicles')
    .select(
      'id, lot, name, image_url, current_state:vehicle_states!vehicles_current_state_fk!inner(name, color, is_logistics_phase, is_active, is_final)',
    )
    .is('deleted_at', null)
    .eq('current_state.is_logistics_phase', true)
    .eq('current_state.is_active', true)
    .eq('current_state.is_final', false)
    .order('name')
    .order('id')
    .range(offset, offset + LOGISTICS_VEHICLE_SEARCH_PAGE_SIZE)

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
    items: rows.slice(0, LOGISTICS_VEHICLE_SEARCH_PAGE_SIZE).map((row) => {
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
    hasMore: rows.length > LOGISTICS_VEHICLE_SEARCH_PAGE_SIZE,
  }
}
