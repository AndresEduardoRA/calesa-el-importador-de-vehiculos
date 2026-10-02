import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  indexStateRoleGrants,
  type StateRoleGrants,
} from '@/features/vehiculos/lib/state-targets'

/**
 * Los roles adicionales concedidos en el flujo de vehículos (las dos tablas
 * puente de A7, docs/repuestos-y-flujos.md §4.2), con la clave del rol, para
 * `resolveStateTargets`.
 *
 * Se leen enteras, como `vehicle_states`/`vehicle_state_transitions`: son
 * configuración (a lo sumo fases × roles), no filas por vehículo, así que no
 * hay página que acotar. La RLS las abre a cualquier autenticado.
 */
export async function getStateRoleGrants(): Promise<StateRoleGrants> {
  const supabase = await createClient()
  const [{ data: states }, { data: transitions }] = await Promise.all([
    supabase
      .from('vehicle_state_allowed_roles')
      .select('state_id, role:roles(key)'),
    supabase
      .from('vehicle_state_transition_allowed_roles')
      .select('transition_id, role:roles(key)'),
  ])
  return indexStateRoleGrants({
    states: states ?? [],
    transitions: transitions ?? [],
  })
}
