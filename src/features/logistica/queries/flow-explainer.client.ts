import { createClient } from '@/lib/supabase/client'
import { effectiveStaleThreshold } from '@/features/configuracion/lib/stale-policy'
import { fetchStalePolicy } from '@/features/configuracion/queries/stale-policy.client'
import type {
  DocumentType,
  VehicleState,
  VehicleStateRequirement,
  VehicleStateTransition,
} from '@/types/database'

/** Una espera de una fase de USA a una fase de Repuestos (E2, docs/flujos-por-origen.md §3.2). */
export interface FlowExplainerWaitRow {
  id: string
  stateId: string
  /** El nombre de la fase de Repuestos que hay que esperar. */
  waitStateName: string
  isBlocking: boolean
}

export interface FlowExplainerData {
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  requirements: VehicleStateRequirement[]
  /** Las esperas a otro flujo, aparte de los documentos. */
  waits: FlowExplainerWaitRow[]
  documentTypes: DocumentType[]
  /** Vehículos vivos por fase, hoy. `null` si el agregado falló. */
  vehicleCounts: Record<string, number> | null
  /**
   * El umbral de una fase sin umbral propio (`effectiveStaleThreshold`): el valor
   * por defecto de configuración, o 0 si la alerta por demora está apagada.
   * `null` si no se pudo leer.
   */
  staleDaysDefault: number | null
}

export const EMPTY_FLOW_EXPLAINER_DATA: FlowExplainerData = {
  states: [],
  transitions: [],
  requirements: [],
  waits: [],
  documentTypes: [],
  vehicleCounts: null,
  staleDaysDefault: null,
}

/**
 * Todo lo que necesita el drawer explicativo del flujo, en una tanda, al
 * abrirse — nunca en el render del layout de `(logistica)` (ver
 * `FlowExplainerButton`).
 *
 * Lee cuatro catálogos de cardinalidad fija (24 estados, ~46 transiciones,
 * ~15 requisitos, ~15 tipos de documento) más la política de demora (`flow_settings` y `app_settings`):
 * `vehicle_states`, `vehicle_state_transitions`, `vehicle_state_requirements`
 * y `document_types` tienen policies "leer todos"/"leer" (`USING (true)`)
 * para cualquier autenticado, así que se leen enteras y sin acotar, igual
 * que ya hace `getFlujosData()` server-side en `configuracion`. Las
 * transiciones alimentan `buildFlowExplainerModel()`, que las necesita para
 * separar "antes" de "después" de la cadena por el grafo real, no por
 * `sort_order` (ver el comentario de esa función).
 *
 * `logistics_chain_summary` recibe `scoped` de quien monta el botón: desde
 * que la sección se abre por clave (H11) entra un rol adicional sin
 * `logistics.read.all`, y las cifras del explicador tienen que ser las de su
 * alcance, las mismas que La cadena. La base no deja pedir de más
 * (`logistics_chain_scope` recorta sin la clave aunque llegue `false`); el
 * argumento evita pedir de menos a quien sí la tiene. Ver
 * `src/features/logistica/lib/vehicle-scope.ts`.
 */
export async function fetchFlowExplainerData(
  scoped: boolean,
): Promise<FlowExplainerData> {
  const supabase = createClient()

  const [
    statesRes,
    transitionsRes,
    requirementsRes,
    waitsRes,
    documentTypesRes,
    summaryRes,
    stalePolicy,
  ] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('*')
      .order('sort_order')
      .returns<VehicleState[]>(),
    supabase
      .from('vehicle_state_transitions')
      .select('*')
      .returns<VehicleStateTransition[]>(),
    supabase
      .from('vehicle_state_requirements')
      .select('*')
      .eq('kind', 'document')
      .returns<VehicleStateRequirement[]>(),
    // E2: las esperas a otro flujo (un requisito `kind = 'wait'`). Configuración del flujo,
    // de lectura abierta a `authenticated`: se lee entera, como los requisitos de arriba. El
    // nombre de la fase de Repuestos viene del embed; `part_states` también es de lectura abierta.
    supabase
      .from('vehicle_state_requirements')
      .select('id, state_id, is_blocking, part_states(name)')
      .eq('kind', 'wait'),
    supabase.from('document_types').select('*').returns<DocumentType[]>(),
    supabase.rpc('logistics_chain_summary', { p_scoped: scoped }),
    fetchStalePolicy(),
  ])

  if (statesRes.error) {
    return EMPTY_FLOW_EXPLAINER_DATA
  }

  const vehicleCounts = summaryRes.error
    ? null
    : Object.fromEntries(
        (summaryRes.data ?? [])
          .filter(
            (row): row is typeof row & { state_id: string } =>
              row.state_id != null,
          )
          .map((row) => [row.state_id, row.vehicle_count ?? 0]),
      )

  return {
    states: statesRes.data ?? [],
    transitions: transitionsRes.data ?? [],
    requirements: requirementsRes.data ?? [],
    waits: (waitsRes.data ?? []).map((w) => ({
      id: w.id,
      stateId: w.state_id,
      waitStateName: w.part_states?.name ?? '—',
      isBlocking: w.is_blocking,
    })),
    documentTypes: documentTypesRes.data ?? [],
    vehicleCounts,
    staleDaysDefault:
      stalePolicy != null ? effectiveStaleThreshold(stalePolicy, null) : null,
  }
}
