import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import {
  chinaDocumentTypeAsDocumentType,
  chinaRequirementAsFlowRequirement,
  chinaStateAsFlowState,
  chinaTransitionAsFlowTransition,
} from '@/features/configuracion/lib/china-flow-data'
import { STALE_DAYS_FALLBACK } from '@/features/configuracion/lib/stale-policy'
import type { FlujosData } from './flujos'
import { getFlowConnectionsData } from './flujos-conexiones'
import {
  getOutOfRuleByPhase,
  getOutOfRuleVisibility,
} from './flujos-out-of-rule'
import { getPhaseFlowRoleGrants } from './flujos-phase-roles'

/**
 * Todo lo que necesita la pestaña **China** de `/configuracion/flujos` (C1), con la misma
 * forma que `getFlujosData()` y `getPartFlowData()` para que la pantalla no sepa de qué flujo
 * viene: las filas de China se adaptan con `lib/china-flow-data.ts`.
 *
 * **Conteos por fase (C3)**: `vehicleCounts` (unidades paradas en la fase) e `historyCounts`
 * (unidades que la tienen en su historial, de cualquiera de los dos lados) salen de
 * `china_flow_counts()`, una RPC de **agregados** con gate `flows.china.write` o
 * `china.unit.read`. No son un `count` por la RLS de `china_units`: quien abre esta pestaña con
 * sólo `flows.china.write` no lee unidades y la RLS le daría ceros falsos («no hay ninguna
 * unidad acá») sobre fases que sí tienen. Una sola llamada, no una por fase. Los nombres
 * `vehicleCounts`/`historyCounts` son los del contrato compartido con los otros dos flujos, y
 * con ellos el diálogo de borrar una fase anticipa lo que `delete_china_unit_state` rechazaría.
 * **Un error lanza**, no cae a «cero»: un cero porque la lectura falló se leería como «puedo
 * borrar esta fase».
 *
 * Lo que China todavía **no** tiene, y por lo tanto va vacío (no es un `null` que esconda un
 * error):
 *  · `autoAssignCounts` y duraciones (el promedio real por fase): China no los calcula.
 *  · Documentos cargados por tipo: el catálogo de tipos de documento de China es una página aparte
 *    (`/china/tipos-de-documento`, `documentCatalog: 'page'`), que cuenta las referencias por valor
 *    (`get_china_document_type_reference_counts`): esta pestaña no los necesita.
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
    { data: documentTypes },
    { data: appSettings },
    counts,
    roleGrants,
    connections,
    outOfRule,
    outOfRuleVisibility,
  ] = await Promise.all([
    supabase
      .from('china_unit_states')
      .select('*')
      .order('sort_order')
      .order('name')
      .order('id'),
    supabase.from('china_unit_state_transitions').select('*'),
    supabase.from('china_unit_state_requirements').select('*'),
    supabase
      .from('china_document_types')
      .select('*')
      .order('sort_order')
      .order('name'),
    // El umbral que heredan las fases sin uno propio (D1): el mismo `app_settings` que USA, porque
    // `flow_stale_threshold('china', …)` lo toma de ahí. Acá sólo se MUESTRA el configurado.
    supabase
      .from('app_settings')
      .select('logistics_stale_days_default')
      .eq('id', 1)
      .maybeSingle(),
    readWithRetry('china_flow_counts', () => supabase.rpc('china_flow_counts')),
    getPhaseFlowRoleGrants('china'),
    getFlowConnectionsData('china'),
    getOutOfRuleByPhase(supabase, 'china'),
    getOutOfRuleVisibility('china'),
  ])

  const vehicleCounts: Record<string, number> = {}
  const historyCounts: Record<string, number> = {}
  for (const c of counts ?? []) {
    vehicleCounts[c.state_id] = Number(c.unit_count)
    historyCounts[c.state_id] = Number(c.history_count)
  }

  return {
    states: (states ?? []).map(chinaStateAsFlowState),
    transitions: (transitions ?? []).map(chinaTransitionAsFlowTransition),
    requirements: (requirements ?? []).map(chinaRequirementAsFlowRequirement),
    documentTypes: (documentTypes ?? []).map(chinaDocumentTypeAsDocumentType),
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
    staleDefaultDays:
      appSettings?.logistics_stale_days_default ?? STALE_DAYS_FALLBACK,
  }
}
