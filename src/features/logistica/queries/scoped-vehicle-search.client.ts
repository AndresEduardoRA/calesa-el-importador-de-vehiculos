import { createClient } from '@/lib/supabase/client'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import type { VehicleSearchPage } from '@/features/vehiculos/types'

type BrowserClient = ReturnType<typeof createClient>

/** La marca de fase que decide qué vehículos ofrece cada buscador. */
export type VehiclePickerPhaseFlag =
  | 'is_logistics_phase'
  | 'allows_container_assignment'
  | 'allows_customs_declaration'

/**
 * La misma búsqueda que los buscadores de la sección, para quien sólo ve sus
 * vehículos (sin `logistics.read.all`; lo decide el servidor y baja como
 * `scoped`, porque los permisos no se consultan desde el navegador). Desde que
 * la sección se abre por clave (H11) entra un rol adicional con alcance
 * «propios», y `vehicles` es de lectura abierta: sin esto los buscadores de
 * «Agregar vehículo» le ofrecerían vehículos ajenos que la base después
 * rechaza (escribir pide `can_access_vehicle_logistics`). la página sale de `logistics_vehicles_scoped` (el recorte del
 * asesor, en SQL) y la foto y el nombre de la fase se completan acotados a los
 * ids de esa página. Las fases admitidas se leen del catálogo (chico), con la
 * misma marca, activa y no final que pide cada buscador.
 */
export async function searchScopedPhaseVehicles(
  supabase: BrowserClient,
  flag: VehiclePickerPhaseFlag,
  query: string,
  offset: number,
  pageSize: number,
): Promise<VehicleSearchPage> {
  const { data: states, error: statesError } = await supabase
    .from('vehicle_states')
    .select('id, name, color')
    .eq(flag, true)
    .eq('is_active', true)
    .eq('is_final', false)
  if (statesError) {
    throw statesError
  }
  const stateById = new Map((states ?? []).map((s) => [s.id, s]))
  if (stateById.size === 0) {
    return { items: [], hasMore: false }
  }

  const clean = query.trim()
  let request = supabase
    .from('logistics_vehicles_scoped')
    .select('id, lot, name, current_state_id')
    .is('deleted_at', null)
    .in('current_state_id', [...stateById.keys()])
    .order('name')
    .order('id')
    .range(offset, offset + pageSize)

  if (clean) {
    const pattern = quoteFilterValue(`%${escapeLikePattern(clean)}%`)
    request = request.or(`name.ilike.${pattern},lot.ilike.${pattern}`)
  }

  const { data, error } = await request
  if (error) {
    throw error
  }
  const rows = (data ?? []).slice(0, pageSize)
  const ids = rows.flatMap((r) => (r.id != null ? [r.id] : []))

  const images = new Map<string, string | null>()
  if (ids.length > 0) {
    const { data: vehicles } = await supabase
      .from('vehicles')
      .select('id, image_url')
      .in('id', ids)
    for (const v of vehicles ?? []) {
      images.set(v.id, v.image_url)
    }
  }

  return {
    items: rows.flatMap((row) => {
      if (row.id == null) {
        return []
      }
      const state =
        row.current_state_id != null
          ? stateById.get(row.current_state_id)
          : undefined
      return [
        {
          id: row.id,
          lot: row.lot ?? '',
          name: row.name ?? '',
          image_url: images.get(row.id) ?? null,
          current_state_name: state?.name ?? null,
          current_state_color: state?.color ?? null,
        },
      ]
    }),
    hasMore: (data ?? []).length > pageSize,
  }
}
