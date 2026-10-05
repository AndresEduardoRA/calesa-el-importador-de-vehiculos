import 'server-only'
import { createClient } from '@/lib/supabase/server'
import {
  partDocumentTypeAsDocumentType,
  partRequirementAsFlowRequirement,
  partStateAsFlowState,
  partTransitionAsFlowTransition,
} from '@/features/configuracion/lib/part-flow-data'
import type { FlujosData } from './flujos'
import { getFlowConnectionsData } from './flujos-conexiones'
import {
  getOutOfRuleByPhase,
  getOutOfRuleVisibility,
} from './flujos-out-of-rule'
import { getPhaseFlowRoleGrants } from './flujos-phase-roles'

/**
 * Todo lo que necesita la pestaña **Repuestos** de `/configuracion/flujos`
 * (B2b), con la misma forma que `getFlujosData()` para que la pantalla no sepa
 * de qué flujo viene: las filas de repuestos se adaptan con
 * `lib/part-flow-data.ts`.
 *
 * Lo que repuestos todavía **no** tiene, y por lo tanto va vacío (no es un
 * `null` que esconda un error):
 *  · `autoAssignCounts`: no hay autoclasificación de fases en repuestos.
 *  · Duraciones y umbral de demora: fuera de alcance (§13).
 *  · Documentos cargados por tipo: el catálogo de tipos de documento de repuestos es una
 *    página aparte (`/repuestos/catalogos`, `documentCatalog: 'page'`), que cuenta las
 *    referencias por valor (`get_parts_catalog_reference_counts`, ya incluye
 *    `part_item_documents` desde B6): esta pestaña no los necesita.
 *
 * **Conteos por fase (B4a)**: `vehicleCounts` (repuestos parados en la fase) e
 * `historyCounts` (repuestos que la tienen en su historial, de cualquiera de los
 * dos lados) salen de `part_flow_counts()`, una RPC de **agregados** con gate
 * `flows.parts.write` o `parts.project.read`. No son un `count` por la RLS de
 * `part_items`: quien abre esta pestaña con sólo `flows.parts.write` no lee
 * repuestos y la RLS le daría ceros falsos («no hay ningún repuesto acá») sobre
 * fases que sí tienen. Una sola llamada, no una por fase. Los nombres
 * `vehicleCounts`/`historyCounts` son los del contrato compartido con vehículos.
 *
 * Se lee todo entero: son catálogos de cardinalidad fija (una decena de fases),
 * como en vehículos.
 */
export async function getPartFlowData(): Promise<FlujosData> {
  const supabase = await createClient()

  const [
    { data: states },
    { data: transitions },
    { data: requirements },
    { data: documentTypes },
    { data: counts },
    roleGrants,
    connections,
    outOfRule,
    outOfRuleVisibility,
  ] = await Promise.all([
    supabase
      .from('part_states')
      .select('*')
      .order('sort_order')
      .order('name')
      .order('id'),
    supabase.from('part_state_transitions').select('*'),
    supabase.from('part_state_requirements').select('*'),
    supabase
      .from('part_document_types')
      .select('*')
      .order('sort_order')
      .order('name'),
    supabase.rpc('part_flow_counts'),
    getPhaseFlowRoleGrants('parts'),
    getFlowConnectionsData('parts'),
    getOutOfRuleByPhase(supabase, 'parts'),
    getOutOfRuleVisibility('parts'),
  ])

  const vehicleCounts: Record<string, number> = {}
  const historyCounts: Record<string, number> = {}
  for (const c of counts ?? []) {
    vehicleCounts[c.state_id] = Number(c.item_count)
    historyCounts[c.state_id] = Number(c.history_count)
  }

  return {
    states: (states ?? []).map(partStateAsFlowState),
    transitions: (transitions ?? []).map(partTransitionAsFlowTransition),
    requirements: (requirements ?? []).map(partRequirementAsFlowRequirement),
    documentTypes: (documentTypes ?? []).map(partDocumentTypeAsDocumentType),
    vehicleCounts,
    historyCounts,
    autoAssignCounts: {},
    documentUsageCounts: {},
    documentReferenceCounts: {},
    roleGrants,
    connections,
    outOfRule,
    outOfRuleVisibility,
    durations: [],
    staleDefaultDays: 0,
  }
}
