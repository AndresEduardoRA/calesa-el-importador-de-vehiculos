import 'server-only'
import { createClient } from '@/lib/supabase/server'
import {
  chinaRequirementAsFlowRequirement,
  chinaStateAsFlowState,
  chinaTransitionAsFlowTransition,
  NO_CHINA_DOCUMENT_TYPES,
} from '@/features/configuracion/lib/china-flow-data'
import type { FlujosData } from './flujos'
import { getFlowConnectionsData } from './flujos-conexiones'
import { getPhaseFlowRoleGrants } from './flujos-phase-roles'

/**
 * Todo lo que necesita la pestaña **China** de `/configuracion/flujos` (C1), con la misma
 * forma que `getFlujosData()` y `getPartFlowData()` para que la pantalla no sepa de qué flujo
 * viene: las filas de China se adaptan con `lib/china-flow-data.ts`.
 *
 * Lo que China todavía **no** tiene, y por lo tanto va vacío (no es un `null` que esconda un
 * error):
 *  · **Conteos por fase** (`vehicleCounts`, `historyCounts`): no hay unidades (`china_units`
 *    nace en C2). Cuando existan saldrán de una RPC de agregados, no de un `count` por RLS,
 *    como `part_flow_counts` (B4a): quien abre esta pestaña con sólo `flows.china.write` no
 *    leería unidades y la RLS le daría ceros falsos.
 *  · `autoAssignCounts`, duraciones y umbral de demora: la demora de China es D1.
 *  · Tipos de documento: llegan con C5.
 *
 * Se lee todo entero: son catálogos de cardinalidad fija (una decena de fases), como en los
 * otros dos flujos.
 */
export async function getChinaFlowData(): Promise<FlujosData> {
  const supabase = await createClient()

  const [
    { data: states },
    { data: transitions },
    { data: requirements },
    roleGrants,
    connections,
  ] = await Promise.all([
    supabase
      .from('china_unit_states')
      .select('*')
      .order('sort_order')
      .order('name')
      .order('id'),
    supabase.from('china_unit_state_transitions').select('*'),
    supabase.from('china_unit_state_requirements').select('*'),
    getPhaseFlowRoleGrants('china'),
    getFlowConnectionsData('china'),
  ])

  return {
    states: (states ?? []).map(chinaStateAsFlowState),
    transitions: (transitions ?? []).map(chinaTransitionAsFlowTransition),
    requirements: (requirements ?? []).map(chinaRequirementAsFlowRequirement),
    documentTypes: NO_CHINA_DOCUMENT_TYPES,
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    documentUsageCounts: {},
    documentReferenceCounts: {},
    roleGrants,
    connections,
    durations: [],
    staleDefaultDays: 0,
  }
}
