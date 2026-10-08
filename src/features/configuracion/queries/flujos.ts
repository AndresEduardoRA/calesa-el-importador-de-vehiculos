import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type {
  FlowConnectionsInput,
  FlowRequirementRow,
} from '@/features/configuracion/lib/flow-model'
import type {
  OutOfRuleByPhase,
  OutOfRuleVisibility,
} from '@/lib/phase-out-of-rule'
import type { FlowRoleGrants } from '@/features/configuracion/lib/flow-role-rules'
import { STALE_DAYS_FALLBACK } from '@/features/configuracion/lib/stale-policy'
import { getFlowConnectionsData } from './flujos-conexiones'
import {
  getOutOfRuleByPhase,
  getOutOfRuleVisibility,
} from './flujos-out-of-rule'
import { getFlowRoleGrants } from './flujos-roles'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
  VehicleStateRequirement,
  VehicleStateTransition,
} from '@/types/database'

/** Promedio real de estadía de una fase, de `logistics_state_durations`. */
export interface PhaseDuration {
  stateId: string
  avgDays: number | null
  closedSpans: number
}

export interface FlujosData {
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  /** La fila común a los tres flujos (`threshold_pct` sólo la trae USA). */
  requirements: FlowRequirementRow[]
  documentTypes: DocumentType[]
  /** Vehículos vivos por `current_state_id`. Clave ausente = cero. */
  vehicleCounts: Record<string, number>
  /**
   * Vehículos que tienen la fase en su historial (`vehicle_state_history`,
   * de cualquiera de los dos lados) — una de las cuatro condiciones que
   * `delete_vehicle_state` exige para borrar de verdad.
   */
  historyCounts: Record<string, number>
  /**
   * Vehículos que la usan como `auction_auto_state_id` (autoclasificación de
   * subasta). Esa FK es `RESTRICT`, así que es otra de las cuatro
   * condiciones de `delete_vehicle_state`.
   */
  autoAssignCounts: Record<string, number>
  /**
   * `vehicle_documents` no borrados por `document_type_id`. Es lo que hace
   * que jubilar un tipo no sea sorpresa: cuántos documentos reales quedan
   * atados a él. Clave ausente = cero.
   */
  documentUsageCounts: Record<string, number>
  /**
   * Todas las filas históricas de `vehicle_documents`, incluidas las de
   * borrado suave y las de vehículos en papelera que RLS oculta. Cualquier
   * valor mayor a cero impide borrar físicamente el tipo porque la FK y el
   * historial siguen vivos.
   */
  documentReferenceCounts: Record<string, number>
  durations: PhaseDuration[]
  /**
   * Roles adicionales concedidos en fases y transiciones (A7) y los roles que
   * el inspector puede ofrecer, con su dominancia. Ver `getFlowRoleGrants`.
   */
  roleGrants: FlowRoleGrants
  /** `app_settings.logistics_stale_days_default`: el umbral que todas heredan. */
  staleDefaultDays: number
  /**
   * El otro extremo de las esperas (E3): las fases del otro flujo y las esperas suyas
   * que nombran las de éste. Ver `getFlowConnectionsData`.
   */
  connections: FlowConnectionsInput
  /**
   * Quiénes están «fuera de regla» en cada fase (H3): parados en una fase sin cumplir lo que ésta pide
   * de forma bloqueante, con el evaluador de la RPC de cambio de fase y sólo lo que quien mira puede
   * ver. Ausente = no se lee (los tests de pantalla que no lo necesitan); una fase ausente = nadie.
   */
  outOfRule?: OutOfRuleByPhase
  /** Cuánto de cada fase ve quien mira (`all` por defecto): para que «Fuera de regla» diga cuando no ve a todos. */
  outOfRuleVisibility?: OutOfRuleVisibility
  /**
   * Las categorías de gasto (H13), para «Se usa como»: cuál son los tributos aduaneros. Sólo USA;
   * ausente = no se ofrece.
   */
  expenseCategories?: ExpenseCategory[]
  /**
   * Vehículos con referencia de embarque (`logistics_vehicles.shipment_reference`, ya recortada), los
   * que el portal muestra con bloque «Embarque» (H19). Lo lee «Revisar» para avisar cuando la regla
   * «Para el cliente, el vehículo llegó al entrar a…» está vacía. Sólo USA; ausente = no se avisa.
   */
  shipmentReferenceCount?: number
}

/**
 * Todo lo que necesita `/configuracion/flujos`, en una tanda.
 *
 * **Escala**: opera sobre catálogos de cardinalidad fija —24 estados, ~15 tipos
 * de documento, ~15 requisitos— así que se leen enteros. Los conteos por fase
 * son `count: 'exact', head: true` en paralelo, uno por estado, **sin listas de
 * ids**: es el patrón de `getLogisticsPhaseFolders` y la razón por la que esta
 * pantalla no puede chocar contra el techo de ~200 uuids en una URL — acá el
 * riesgo es nulo porque la cardinalidad de los catálogos está fija.
 *
 * `logistics_state_durations` se lee entera y sin acotar a propósito: es una
 * vista **pre-agregada, una fila por estado**, y acotarla en TypeScript
 * obligaría a traer `logistics_state_spans` —el historial completo— a la app
 * para agregarlo acá. Es la excepción que `CLAUDE.md` contempla.
 *
 * **El orden es TOTAL**: `sort_order, name, id`. `sort_order` no tiene UNIQUE,
 * así que dos fases pueden empatar mientras alguien reordena la cadena; con
 * `order('sort_order')` a secas, dos recargas devuelven órdenes distintos y la
 * cadena "baila". El empate se denuncia en la franja «Revisar», no se esconde.
 */
export async function getFlujosData(): Promise<FlujosData> {
  const supabase = await createClient()

  const [
    { data: states },
    { data: transitions },
    { data: requirements },
    { data: documentTypes },
    { data: durations },
    { data: settings },
    { data: documentReferenceRows },
    roleGrants,
    connections,
    outOfRule,
    outOfRuleVisibility,
    { count: shipmentReferenceCount },
  ] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('*')
      .order('sort_order')
      .order('name')
      .order('id')
      .returns<VehicleState[]>(),
    supabase
      .from('vehicle_state_transitions')
      .select('*')
      .returns<VehicleStateTransition[]>(),
    supabase
      .from('vehicle_state_requirements')
      .select('*')
      .returns<VehicleStateRequirement[]>(),
    supabase
      .from('document_types')
      .select('*')
      .order('sort_order')
      .order('name')
      .returns<DocumentType[]>(),
    supabase
      .from('logistics_state_durations')
      .select('state_id, avg_days, closed_spans'),
    supabase
      .from('app_settings')
      .select('logistics_stale_days_default')
      .eq('id', 1)
      .maybeSingle(),
    // La RLS normal esconde documentos borrados o de vehículos en papelera.
    // El RPC devuelve sólo el agregado que hace falta para anticipar si el FK
    // permite borrar el tipo; la mutación reafirma la condición bajo candado.
    supabase.rpc('get_document_type_reference_counts'),
    getFlowRoleGrants(),
    getFlowConnectionsData('usa'),
    getOutOfRuleByPhase(supabase, 'usa'),
    getOutOfRuleVisibility('usa'),
    // Head-only: sólo el número. La RLS acota a lo que ve quien mira y esconde la papelera.
    supabase
      .from('logistics_vehicles')
      .select('id', { count: 'exact', head: true })
      .not('shipment_reference', 'is', null)
      .is('deleted_at', null),
  ])
  const expenseCategories = await readWithRetry('expense_categories', () =>
    supabase
      .from('expense_categories')
      .select('*')
      .order('sort_order')
      .order('name')
      .returns<ExpenseCategory[]>(),
  )

  const stateList = states ?? []
  const documentTypeList = documentTypes ?? []

  const [vehicleCounts, historyCounts, autoAssignCounts, documentUsageCounts] =
    await Promise.all([
      countVehiclesByState(supabase, stateList),
      countHistoryByState(supabase, stateList),
      countAutoAssignByState(supabase, stateList),
      countDocumentsByType(supabase, documentTypeList),
    ])

  const documentReferenceCounts = Object.fromEntries(
    (documentReferenceRows ?? []).map((row) => [
      row.document_type_id,
      Number(row.reference_count),
    ]),
  )

  return {
    states: stateList,
    transitions: transitions ?? [],
    requirements: requirements ?? [],
    documentTypes: documentTypeList,
    vehicleCounts,
    historyCounts,
    autoAssignCounts,
    documentUsageCounts,
    documentReferenceCounts,
    roleGrants,
    connections,
    outOfRule,
    outOfRuleVisibility,
    expenseCategories: expenseCategories ?? [],
    shipmentReferenceCount: shipmentReferenceCount ?? 0,
    durations: (durations ?? []).map((d) => ({
      stateId: d.state_id as string,
      avgDays: d.avg_days as number | null,
      closedSpans: Number(d.closed_spans ?? 0),
    })),
    staleDefaultDays:
      settings?.logistics_stale_days_default ?? STALE_DAYS_FALLBACK,
  }
}

/**
 * Un `count: 'exact', head: true` por estado, en paralelo. Head-only: no baja
 * ni una fila, sólo el número del `Content-Range`, así que el costo no crece
 * con el inventario.
 *
 * Son tres funciones y no una parametrizada porque el cliente de Supabase
 * tipa la columna de `.eq()` contra la relación concreta: unificarlas
 * obligaría a un cast que anularía justamente la comprobación que destapó
 * bugs reales en este repo.
 */
async function countVehiclesByState(
  supabase: Awaited<ReturnType<typeof createClient>>,
  states: VehicleState[],
): Promise<Record<string, number>> {
  const results = await Promise.all(
    states.map(async (s) => {
      const { count } = await supabase
        .from('vehicles')
        .select('id', { count: 'exact', head: true })
        .eq('current_state_id', s.id)
        .is('deleted_at', null)
      return [s.id, count ?? 0] as const
    }),
  )
  return Object.fromEntries(results)
}

/**
 * Vehículos que pasaron por la fase: lo que impide borrarla.
 *
 * **Cuenta los dos lados**, no sólo `to_state_id`: una fase puede tener
 * historial SOLO como `from_state_id` y nunca como `to_state_id` — el caso
 * típico es la fase inicial, de la que todo vehículo SALE pero a la que casi
 * nadie vuelve a ENTRAR. Contar un solo lado la mostraría "sin historial"
 * cuando en realidad `delete_vehicle_state` la va a rechazar igual (las dos
 * FK de `vehicle_state_history` son `NO ACTION`) — con el número mal, no con
 * el rechazo mal.
 */
async function countHistoryByState(
  supabase: Awaited<ReturnType<typeof createClient>>,
  states: VehicleState[],
): Promise<Record<string, number>> {
  const results = await Promise.all(
    states.map(async (s) => {
      const { count } = await supabase
        .from('vehicle_state_history')
        .select('id', { count: 'exact', head: true })
        .or(`from_state_id.eq.${s.id},to_state_id.eq.${s.id}`)
      return [s.id, count ?? 0] as const
    }),
  )
  return Object.fromEntries(results)
}

/**
 * Vehículos que usan la fase como `auction_auto_state_id`
 * (autoclasificación de subasta). Esa FK es `RESTRICT`: nadie la contaba
 * hasta que `delete_vehicle_state` necesitó poder explicar el rechazo antes
 * de que la base lo tire como error crudo.
 */
async function countAutoAssignByState(
  supabase: Awaited<ReturnType<typeof createClient>>,
  states: VehicleState[],
): Promise<Record<string, number>> {
  const results = await Promise.all(
    states.map(async (s) => {
      const { count } = await supabase
        .from('vehicles')
        .select('id', { count: 'exact', head: true })
        .eq('auction_auto_state_id', s.id)
      return [s.id, count ?? 0] as const
    }),
  )
  return Object.fromEntries(results)
}

/**
 * Conteo de evidencia viva para explicar una jubilación. El conteo histórico
 * que decide si se puede borrar físicamente viene del RPC agregado de arriba:
 * la RLS de esta consulta oculta correctamente las filas borradas.
 */
async function countDocumentsByType(
  supabase: Awaited<ReturnType<typeof createClient>>,
  documentTypes: DocumentType[],
): Promise<Record<string, number>> {
  const results = await Promise.all(
    documentTypes.map(async (d) => {
      const { count } = await supabase
        .from('vehicle_documents')
        .select('id', { count: 'exact', head: true })
        .eq('document_type_id', d.id)
        .is('deleted_at', null)
      return [d.id, count ?? 0] as const
    }),
  )
  return Object.fromEntries(results)
}
