import 'server-only'

import type { createClient } from '@/lib/supabase/server'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

export interface AdvisorVehicleScope {
  /** Expresión PostgREST para `.or(...)`: sus leads, los vehículos vinculados
   *  a ellos, y los que él mismo registró. */
  orFilter: string
  /** false solo si el asesor no tiene NINGÚN vehículo accesible (sin leads
   *  propios ni vehículos registrados por él) — distingue "sin acceso" de
   *  "sin vehículos en esta fase/página todavía". Sin filtrar por fase ni por
   *  el resto de los filtros activos: es "¿tiene algo, alguna vez?", no
   *  "¿tiene algo con estos filtros?". */
  hasAnyAccessibleVehicle: boolean
}

/**
 * Alcance de un asesor sobre vehículos de logística. Extraído de
 * `getOperationsBoardData` (el tablero) al aparecer el segundo consumidor
 * (`getLogisticsVehiclesList`, la lista paginada), **sin cambiar la regla**:
 * sigue resuelta contra el rol REAL del caller (`requireProfile()`), nunca
 * contra la perspectiva simulada — perspective-blind a propósito, mismo
 * criterio que `can_access_vehicle_logistics()` en SQL, que tampoco mira la
 * perspectiva (ver README de `logistica`, "Alcance por vehículo"). Si ese
 * criterio cambia alguna vez, es una decisión de perspectiva a nivel de
 * proyecto, no un parche acá.
 *
 * El `orFilter` sirve tanto contra `vehicles` como contra la vista
 * `logistics_vehicles` (Fase 3): ambas exponen las mismas columnas `id`,
 * `created_by` y `current_lead_id` que este filtro necesita.
 */
export async function getAdvisorVehicleScope(
  supabase: SupabaseServerClient,
  advisorProfileId: string,
): Promise<AdvisorVehicleScope> {
  const { data: myLeads } = await supabase.from('leads').select('id')
  const leadIds = (myLeads ?? []).map((l) => l.id)
  const { data: linked } = leadIds.length
    ? await supabase
        .from('vehicle_leads')
        .select('vehicle_id')
        .eq('is_active', true)
        .in('lead_id', leadIds)
    : { data: [] as { vehicle_id: string }[] }
  const linkedIds = (linked ?? []).map((v) => v.vehicle_id)

  const orParts = [`created_by.eq.${advisorProfileId}`]
  if (leadIds.length > 0) {
    orParts.push(`current_lead_id.in.(${leadIds.join(',')})`)
  }
  if (linkedIds.length > 0) {
    orParts.push(`id.in.(${linkedIds.join(',')})`)
  }
  const orFilter = orParts.join(',')

  const { count } = await supabase
    .from('vehicles')
    .select('id', { count: 'exact', head: true })
    .is('deleted_at', null)
    .or(orFilter)

  return { orFilter, hasAnyAccessibleVehicle: (count ?? 0) > 0 }
}
