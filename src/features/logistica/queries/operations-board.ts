import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { normalizeSearch } from '@/lib/utils'
import type { VehicleState } from '@/types/database'
import { BOARD_COLUMN_PAGE_SIZE } from '../lib/board-pagination'
import { computeTransitionBlock } from '../lib/state-transition'
import { getAdvisorVehicleScope } from '../lib/vehicle-scope'
import { getBoardPhaseStates } from './board-states'
import {
  AFORO_NONE,
  DECLARACION_NONE,
  EMBARQUE_NONE,
  LOGISTICS_FILTER_PARAMS,
  parseLogisticsFilters,
  resolveBoardStates,
  type LogisticsFilters,
} from '../lib/logistics-filters'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { BoardVehicle } from '../types'

const MS_PER_DAY = 1000 * 60 * 60 * 24

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/** stateId destino -> documentos bloqueantes que exige esa fase. */
type RequirementsByState = Map<
  string,
  { document_type_id: string; name: string }[]
>

export interface BoardTransitionContext {
  /** Pares (from,to) disponibles entre las columnas del tablero. */
  transitions: { from_state_id: string; to_state_id: string }[]
  transitionsFrom: Map<string, Set<string>>
  requirementsByState: RequirementsByState
}

/** Una página de UNA columna, ya resuelta a lo que consume el tablero. */
export interface BoardColumnPage {
  vehicles: BoardVehicle[]
  /** Total REAL de la fase con los filtros activos — `count: 'exact'`
   *  agregado en BD, no `vehicles.length`. */
  total: number
  /** vehicleId -> stateId destino -> motivo de bloqueo, solo para los
   *  vehículos de ESTA página. */
  blockedReasons: Record<string, Record<string, string>>
}

export interface OperationsBoardData {
  states: VehicleState[]
  /** Pares (from,to) disponibles entre las columnas del tablero. */
  transitions: { from_state_id: string; to_state_id: string }[]
  vehiclesByState: Record<string, BoardVehicle[]>
  /** Total REAL por fase (con los filtros activos), para la cabecera
   *  "25 de 312" y el "Ver todos": `vehiclesByState[id].length` es menor
   *  cuando la columna supera `BOARD_COLUMN_PAGE_SIZE`. */
  totalByState: Record<string, number>
  /** vehicleId -> stateId destino -> motivo de bloqueo (documento faltante). */
  blockedReasons: Record<string, Record<string, string>>
  /** false: ningún vehículo es arrastrable (el caller no tiene permiso de
   *  escritura). No hay clave de has_permission() para "transicionar estado"
   *  — change_vehicle_state() lo gobierna con vehicle_states.allowed_roles /
   *  vehicle_state_transitions.allowed_roles, donde owner/admin siempre
   *  pueden. Este booleano espeja esa misma regla. */
  canDrag: boolean
  /** false solo puede darse para un asesor sin NINGÚN vehículo accesible
   *  (sin leads propios ni vehículos registrados por él) — distingue "sin
   *  acceso" de "sin vehículos en esta fase todavía", mismo criterio que
   *  `LogisticaResumenTab` en el drawer. Siempre true para admin/owner. */
  hasAnyAccessibleVehicle: boolean
}

/**
 * Grafo de transiciones + requisitos documentales bloqueantes de las columnas
 * del tablero. Dos queries acotadas a los ids de fase (24 filas como mucho en
 * `vehicle_states`), compartidas por la carga inicial y por el route handler
 * que sirve el "Cargar más" — así el motivo de bloqueo de una tarjeta de la
 * página 3 se calcula con exactamente las mismas reglas que el de una de la
 * primera.
 */
export async function getBoardTransitionContext(
  supabase: SupabaseServerClient,
  stateIds: string[],
): Promise<BoardTransitionContext> {
  const [{ data: transitionsRaw }, { data: requirementsRaw }] =
    await Promise.all([
      supabase
        .from('vehicle_state_transitions')
        .select('from_state_id, to_state_id')
        .in('from_state_id', stateIds)
        .in('to_state_id', stateIds),
      supabase
        .from('vehicle_state_requirements')
        .select(
          'state_id, document_type_id, is_blocking, document_type:document_types(name)',
        )
        .in('state_id', stateIds)
        .eq('is_blocking', true),
    ])
  const transitions = transitionsRaw ?? []

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitions) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  const requirementsByState: RequirementsByState = new Map()
  for (const req of requirementsRaw ?? []) {
    const docType = Array.isArray(req.document_type)
      ? req.document_type[0]
      : req.document_type
    const list = requirementsByState.get(req.state_id) ?? []
    list.push({
      document_type_id: req.document_type_id,
      name: docType?.name ?? 'Documento',
    })
    requirementsByState.set(req.state_id, list)
  }

  return { transitions, transitionsFrom, requirementsByState }
}

/**
 * UNA página de UNA columna del tablero.
 *
 * Es el único lugar donde se arma esa query: la carga inicial (`page: 0`) y el
 * "Cargar más" (`/api/logistica/board-column`) pasan por acá, así que no
 * pueden divergir en filtros, orden ni alcance por rol.
 *
 * **Cota dura de la request**: `.eq('current_state_id', …)` + `.range()`, con
 * lo que ningún `.in(...)` de acá abajo (documentos aprobados, asesores del
 * lead) puede superar `BOARD_COLUMN_PAGE_SIZE` ids. Ese es exactamente el
 * bug que documenta la migración `20260816120000`: el `.in('vehicle_id', …)`
 * con el universo entero devolvía `414 URI Too Long` a ~208 uuids, y antes de
 * eso `db-max-rows` truncaba el universo EN SILENCIO. Con `count: 'exact'` el
 * total sale agregado en BD, así que nunca se infiere de las filas traídas.
 *
 * **Orden**: `state_entered_at` (más antiguo primero, que es el propósito del
 * tablero) desempatado por `created_at` e `id`. El desempate no es cosmético:
 * sin un criterio total, dos vehículos con el mismo `state_entered_at` pueden
 * alternar de página entre requests y el "Cargar más" duplicaría o saltearía
 * filas. Es para lo que la vista proyecta `created_at`.
 */
export async function fetchBoardColumn(
  supabase: SupabaseServerClient,
  {
    state,
    page,
    filters,
    q,
    advisorOrFilter,
    transitionsFrom,
    requirementsByState,
  }: {
    state: VehicleState
    /** 0-based. La carga inicial pide 0; el "Cargar más", 1..N. */
    page: number
    filters: LogisticsFilters
    q: string | undefined
    /** Recorte por asesor ya resuelto (`getAdvisorVehicleScope`), o null para
     *  admin/owner. Se queda del lado del servidor a propósito: contiene un
     *  `id.in.(…)` sin cota, y mandarlo al browser sería reexportar el mismo
     *  414 desde el cliente. */
    advisorOrFilter: string | null
  } & Pick<BoardTransitionContext, 'transitionsFrom' | 'requirementsByState'>,
): Promise<BoardColumnPage> {
  let query = supabase
    .from('logistics_vehicles')
    .select(
      'id, lot, name, vin, current_state_id, current_lead_id, state_entered_at, pending_docs_count',
      { count: 'exact' },
    )
    .is('deleted_at', null)
    .eq('current_state_id', state.id)

  if (q) {
    const nq = normalizeSearch(q)
    query = query.or(`name.ilike.%${nq}%,lot.ilike.%${nq}%,vin.ilike.%${nq}%`)
  }
  if (filters.minDays != null) {
    const cutoff = new Date(
      Date.now() - filters.minDays * MS_PER_DAY,
    ).toISOString()
    query = query.lte('state_entered_at', cutoff)
  }
  if (filters.shipmentId === EMBARQUE_NONE) {
    query = query.is('active_shipment_id', null)
  } else if (filters.shipmentId) {
    query = query.eq('active_shipment_id', filters.shipmentId)
  }
  if (filters.declarationId === DECLARACION_NONE) {
    query = query.is('active_declaration_id', null)
  } else if (filters.declarationId) {
    query = query.eq('active_declaration_id', filters.declarationId)
  }
  if (filters.aforo.length > 0) {
    const colors = filters.aforo.filter((a) => a !== AFORO_NONE)
    const wantsNone = filters.aforo.includes(AFORO_NONE)
    if (colors.length > 0 && wantsNone) {
      query = query.or(
        `active_declaration_aforo.in.(${colors.join(',')}),active_declaration_aforo.is.null`,
      )
    } else if (colors.length > 0) {
      query = query.in('active_declaration_aforo', colors)
    } else {
      query = query.is('active_declaration_aforo', null)
    }
  }
  if (filters.pendingDocsOnly === true) {
    query = query.gt('pending_docs_count', 0)
  } else if (filters.pendingDocsOnly === false) {
    query = query.eq('pending_docs_count', 0)
  }
  if (advisorOrFilter) {
    query = query.or(advisorOrFilter)
  }

  const from = page * BOARD_COLUMN_PAGE_SIZE
  query = query
    .order('state_entered_at', { ascending: true, nullsFirst: true })
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .range(from, from + BOARD_COLUMN_PAGE_SIZE - 1)

  const { data, count } = await query
  const rows = (data ?? []).flatMap((v) =>
    v.id != null && v.current_state_id != null
      ? [{ ...v, id: v.id, current_state_id: v.current_state_id }]
      : [],
  )
  const vehicleIds = rows.map((v) => v.id)
  const leadIds = [
    ...new Set(
      rows.flatMap((v) => (v.current_lead_id ? [v.current_lead_id] : [])),
    ),
  ]

  const [{ data: approvedDocs }, { data: leadOwners }] = await Promise.all([
    vehicleIds.length > 0
      ? supabase
          .from('vehicle_documents')
          .select('vehicle_id, document_type_id')
          .in('vehicle_id', vehicleIds)
          .eq('status', 'approved')
          .is('deleted_at', null)
      : Promise.resolve({ data: [] as never[] }),
    leadIds.length > 0
      ? supabase
          .from('lead_advisors')
          .select(
            'lead_id, advisor:profiles!lead_advisors_advisor_id_fkey(full_name)',
          )
          .in('lead_id', leadIds)
          .eq('access_type', 'owner')
          .is('revoked_at', null)
      : Promise.resolve({ data: [] as never[] }),
  ])

  const approvedTypesByVehicle = new Map<string, Set<string>>()
  for (const row of approvedDocs ?? []) {
    const set = approvedTypesByVehicle.get(row.vehicle_id) ?? new Set<string>()
    set.add(row.document_type_id)
    approvedTypesByVehicle.set(row.vehicle_id, set)
  }

  const advisorByLead = new Map<string, string>()
  for (const row of leadOwners ?? []) {
    const advisor = Array.isArray(row.advisor) ? row.advisor[0] : row.advisor
    if (advisor?.full_name) {
      advisorByLead.set(row.lead_id, advisor.full_name)
    }
  }

  const now = Date.now()
  const vehicles: BoardVehicle[] = []
  const blockedReasons: Record<string, Record<string, string>> = {}

  for (const v of rows) {
    const daysInState = Math.floor(
      (now - new Date(v.state_entered_at ?? now).getTime()) / MS_PER_DAY,
    )
    vehicles.push({
      id: v.id,
      lot: v.lot ?? '',
      name: v.name ?? '',
      vin: v.vin,
      currentStateId: v.current_state_id,
      daysInState,
      pendingDocsCount: v.pending_docs_count ?? 0,
      advisorName: v.current_lead_id
        ? (advisorByLead.get(v.current_lead_id) ?? null)
        : null,
    })

    const approvedTypes = approvedTypesByVehicle.get(v.id) ?? new Set<string>()
    const reasonsForVehicle: Record<string, string> = {}
    for (const toStateId of transitionsFrom.get(state.id) ?? []) {
      const reason = computeTransitionBlock({
        fromStateId: state.id,
        toStateId,
        transitionsFrom,
        requirementsByState,
        approvedTypeIds: approvedTypes,
      })
      if (reason) {
        reasonsForVehicle[toStateId] = reason
      }
    }
    if (Object.keys(reasonsForVehicle).length > 0) {
      blockedReasons[v.id] = reasonsForVehicle
    }
  }

  return { vehicles, total: count ?? 0, blockedReasons }
}

/**
 * Alcance del caller sobre vehículos de logística, para las queries del
 * tablero. Compartido por la carga inicial y por el route handler del
 * "Cargar más": ambos tienen que recortar igual, porque la RLS de `vehicles`
 * NO recorta por asesor (`vehicles: leer todos autenticado`) — este filtro es
 * lo único que lo hace.
 */
export async function getBoardVehicleScope(
  supabase: SupabaseServerClient,
  profile: { id: string; role: string },
): Promise<{
  advisorOrFilter: string | null
  hasAnyAccessibleVehicle: boolean
}> {
  if (profile.role !== 'advisor') {
    return { advisorOrFilter: null, hasAnyAccessibleVehicle: true }
  }
  const scope = await getAdvisorVehicleScope(supabase, profile.id)
  return {
    advisorOrFilter: scope.orFilter,
    hasAnyAccessibleVehicle: scope.hasAnyAccessibleVehicle,
  }
}

/**
 * UNA página posterior de UNA columna, para el "Cargar más" del tablero.
 * La sirve el route handler `/api/logistica/board-column`, que es solo
 * transporte: toda la lectura vive acá, como el resto de la capa de datos.
 *
 * Devuelve `null` si `stateId` no es una columna del tablero — el techo y el
 * catálogo de fases se hacen cumplir en el servidor, no escondiendo el botón.
 *
 * El `profile` llega de afuera porque un route handler necesita responder 401
 * en JSON, no el `redirect()` de `requireProfile()`.
 */
export async function getBoardColumnPage(
  profile: { id: string; role: string },
  {
    stateId,
    page,
    searchParams,
  }: { stateId: string; page: number; searchParams: FilterSearchParams },
): Promise<BoardColumnPage | null> {
  const supabase = await createClient()
  const filters = parseLogisticsFilters(searchParams)
  const q = searchParams[LOGISTICS_FILTER_PARAMS.search]

  const allBoardStates = await getBoardPhaseStates()
  const state = allBoardStates.find((s) => s.id === stateId)
  if (!state) {
    return null
  }

  // Mismo contexto de transiciones que la carga inicial, pero acotado a la
  // columna pedida: el "Cargar más" no vuelve a mirar el resto del tablero.
  const [context, scope] = await Promise.all([
    getBoardTransitionContext(
      supabase,
      allBoardStates.map((s) => s.id),
    ),
    getBoardVehicleScope(supabase, profile),
  ])

  return fetchBoardColumn(supabase, {
    state,
    page,
    filters,
    q,
    advisorOrFilter: scope.advisorOrFilter,
    transitionsFrom: context.transitionsFrom,
    requirementsByState: context.requirementsByState,
  })
}

/**
 * Primera página de cada columna del tablero de operaciones.
 *
 * **Paginado por columna** (`BOARD_COLUMN_PAGE_SIZE`, migración
 * `20260816120000`): antes traía TODAS las filas de todas las fases sin
 * límite, lo que `db-max-rows` de PostgREST truncaba en silencio, y encima
 * hacía un `.in('vehicle_id', …)` con todos esos ids para el historial —
 * medido contra este mismo stack, eso devuelve 414 URI Too Long a partir de
 * ~208 ids. Hoy cada columna es una query acotada (ver `fetchBoardColumn`), y
 * las páginas siguientes las pide el cliente de a una columna por vez
 * (`board-column.client.ts`), nunca el tablero entero.
 *
 * Comparte el filtro con la lista paginada (`parseLogisticsFilters`,
 * `getLogisticsVehiclesList`): misma URL, mismo resultado visible desde
 * ambas vistas. Si `filters.fases` viene con valores, el tablero muestra solo
 * esas columnas (no todas atenuadas a 0) — mismo criterio que la lista.
 *
 * Alcance por vehículo: admin/owner ven todo; un asesor solo ve vehículos de
 * leads a los que tiene acceso o que él mismo registró
 * (`getAdvisorVehicleScope`, resuelto contra el rol REAL — ver ese archivo,
 * no se tocó ese criterio acá).
 */
export async function getOperationsBoardData(
  searchParams: FilterSearchParams,
): Promise<OperationsBoardData> {
  const supabase = await createClient()
  const profile = await requireProfile()
  const canDrag = profile.role === 'admin' || profile.role === 'owner'
  const filters = parseLogisticsFilters(searchParams)
  const q = searchParams[LOGISTICS_FILTER_PARAMS.search]

  const allBoardStates = await getBoardPhaseStates()
  const states = resolveBoardStates(allBoardStates, filters.fases)
  const stateIds = states.map((s) => s.id)

  if (stateIds.length === 0) {
    return {
      states,
      transitions: [],
      vehiclesByState: {},
      totalByState: {},
      blockedReasons: {},
      canDrag,
      hasAnyAccessibleVehicle: true,
    }
  }

  const [context, scope] = await Promise.all([
    getBoardTransitionContext(supabase, stateIds),
    getBoardVehicleScope(supabase, profile),
  ])

  const perPhase = await Promise.all(
    states.map(async (state) => ({
      state,
      page: await fetchBoardColumn(supabase, {
        state,
        page: 0,
        filters,
        q,
        advisorOrFilter: scope.advisorOrFilter,
        transitionsFrom: context.transitionsFrom,
        requirementsByState: context.requirementsByState,
      }),
    })),
  )

  const vehiclesByState: Record<string, BoardVehicle[]> = {}
  const totalByState: Record<string, number> = {}
  const blockedReasons: Record<string, Record<string, string>> = {}

  for (const { state, page } of perPhase) {
    vehiclesByState[state.id] = page.vehicles
    totalByState[state.id] = page.total
    Object.assign(blockedReasons, page.blockedReasons)
  }

  return {
    states,
    transitions: context.transitions,
    vehiclesByState,
    totalByState,
    blockedReasons,
    canDrag,
    hasAnyAccessibleVehicle: scope.hasAnyAccessibleVehicle,
  }
}
