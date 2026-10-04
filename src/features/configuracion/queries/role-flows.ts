import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { RoleFlowsData } from '@/features/configuracion/lib/role-flows'
import { groupIds } from './flujos-roles'

/**
 * Lo que hace falta para decir qué puede un rol en cada flujo (el bloque
 * «Flujos» de `/configuracion/roles`, docs/flujos-por-origen.md §6.4): las fases
 * y transiciones de USA, las fases de China y de Repuestos y las concesiones de
 * sus tablas puente (`vehicle_state_allowed_roles`,
 * `vehicle_state_transition_allowed_roles`, `china_unit_state_allowed_roles`,
 * `part_state_allowed_roles`).
 *
 * Son catálogos de cardinalidad fija —una decena de fases y sus transiciones—,
 * de lectura abierta a `authenticated`, así que se leen enteros. **Cada lectura
 * va por `readWithRetry`**: con un `?? []` un 502 se pintaría como «este rol no
 * puede mover nada», que es una afirmación falsa y sin rastro en los logs (deuda
 * 3c de `docs/PLAN.md`). Si sigue fallando, lanza y lo muestra el error boundary.
 */
export async function getRoleFlowsData(): Promise<RoleFlowsData> {
  const supabase = await createClient()

  const [
    usaPhases,
    usaTransitions,
    usaStateGrants,
    usaTransitionGrants,
    chinaPhases,
    chinaStateGrants,
    partPhases,
    partStateGrants,
  ] = await Promise.all([
    readWithRetry('vehicle_states', () =>
      supabase
        .from('vehicle_states')
        .select('id, name, allowed_roles, is_active, is_initial, sort_order'),
    ),
    readWithRetry('vehicle_state_transitions', () =>
      supabase
        .from('vehicle_state_transitions')
        .select('id, from_state_id, to_state_id, allowed_roles'),
    ),
    readWithRetry('vehicle_state_allowed_roles', () =>
      supabase.from('vehicle_state_allowed_roles').select('state_id, role_id'),
    ),
    readWithRetry('vehicle_state_transition_allowed_roles', () =>
      supabase
        .from('vehicle_state_transition_allowed_roles')
        .select('transition_id, role_id'),
    ),
    readWithRetry('china_unit_states', () =>
      supabase
        .from('china_unit_states')
        .select('id, name, is_active, sort_order'),
    ),
    readWithRetry('china_unit_state_allowed_roles', () =>
      supabase
        .from('china_unit_state_allowed_roles')
        .select('state_id, role_id'),
    ),
    readWithRetry('part_states', () =>
      supabase.from('part_states').select('id, name, is_active, sort_order'),
    ),
    readWithRetry('part_state_allowed_roles', () =>
      supabase.from('part_state_allowed_roles').select('state_id, role_id'),
    ),
  ])

  // `readWithRetry` sólo devuelve `null` con `tolerate`, que acá no se usa: el
  // `?? []` es para el tipo, no una forma de tragarse un error.
  return {
    usa: {
      phases: usaPhases ?? [],
      transitions: usaTransitions ?? [],
      stateGrants: groupIds(usaStateGrants ?? [], 'state_id'),
      transitionGrants: groupIds(usaTransitionGrants ?? [], 'transition_id'),
    },
    china: {
      phases: (chinaPhases ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        isActive: p.is_active,
        sortOrder: p.sort_order,
      })),
      stateGrants: groupIds(chinaStateGrants ?? [], 'state_id'),
    },
    parts: {
      phases: (partPhases ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        isActive: p.is_active,
        sortOrder: p.sort_order,
      })),
      stateGrants: groupIds(partStateGrants ?? [], 'state_id'),
    },
  }
}
