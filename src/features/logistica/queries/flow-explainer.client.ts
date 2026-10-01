import { createClient } from '@/lib/supabase/client'
import type {
  DocumentType,
  VehicleState,
  VehicleStateRequirement,
  VehicleStateTransition,
} from '@/types/database'

export interface FlowExplainerData {
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  requirements: VehicleStateRequirement[]
  documentTypes: DocumentType[]
  /** Vehículos vivos por fase, hoy. `null` si el agregado falló. */
  vehicleCounts: Record<string, number> | null
  /** `app_settings.logistics_stale_days_default`. `null` si no se pudo leer. */
  staleDaysDefault: number | null
}

export const EMPTY_FLOW_EXPLAINER_DATA: FlowExplainerData = {
  states: [],
  transitions: [],
  requirements: [],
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
 * ~15 requisitos, ~15 tipos de documento) más un ajuste global:
 * `vehicle_states`, `vehicle_state_transitions`, `vehicle_state_requirements`
 * y `document_types` tienen policies "leer todos"/"leer" (`USING (true)`)
 * para cualquier autenticado, así que se leen enteras y sin acotar, igual
 * que ya hace `getFlujosData()` server-side en `configuracion`. Las
 * transiciones alimentan `buildFlowExplainerModel()`, que las necesita para
 * separar "antes" de "después" de la cadena por el grafo real, no por
 * `sort_order` (ver el comentario de esa función).
 *
 * `logistics_chain_summary` sí necesita `p_scoped`, pero acá se llama
 * siempre con `false`: este botón solo vive dentro de `(logistica)`, cuyo
 * layout ya hace `notFound()` para cualquier rol que no sea admin/owner —
 * los dos roles para los que `logisticsRelationFor()` devuelve
 * `logistics_vehicles` (sin recorte de asesor). Ver
 * `src/features/logistica/lib/vehicle-scope.ts`.
 */
export async function fetchFlowExplainerData(): Promise<FlowExplainerData> {
  const supabase = createClient()

  const [
    statesRes,
    transitionsRes,
    requirementsRes,
    documentTypesRes,
    summaryRes,
    settingsRes,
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
    supabase.from('document_types').select('*').returns<DocumentType[]>(),
    supabase.rpc('logistics_chain_summary', { p_scoped: false }),
    supabase
      .from('app_settings')
      .select('logistics_stale_days_default')
      .eq('id', 1)
      .maybeSingle(),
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
    documentTypes: documentTypesRes.data ?? [],
    vehicleCounts,
    staleDaysDefault: settingsRes.data?.logistics_stale_days_default ?? null,
  }
}
