import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type { VehicleSearchPage } from '@/features/vehiculos/types'
import { searchScopedPhaseVehicles } from './scoped-vehicle-search.client'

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

const PAGE_SIZE = 20

/**
 * Las opciones de «Agregar vehículo» de una declaración (H8): vehículos en una fase **con «Se
 * puede meter o sacar de una declaración» encendido**, activa y no final, fuera de la papelera.
 * Lo de «no final» es de la pantalla: un vehículo terminado no se nacionaliza. Quien decide es la
 * base (el trigger de la ventana); esto sólo evita ofrecer lo que se va a rechazar. Gemela de
 * `searchShipmentGroupVehicles`.
 */
export async function searchCustomsDeclarationVehicles(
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
      'allows_customs_declaration',
      query,
      offset,
      PAGE_SIZE,
    )
  }
  const clean = query.trim()
  let request = supabase
    .from('vehicles')
    .select(
      'id, lot, name, image_url, current_state:vehicle_states!vehicles_current_state_fk!inner(name, color, is_active, is_final, allows_customs_declaration)',
    )
    .is('deleted_at', null)
    .eq('current_state.allows_customs_declaration', true)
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
