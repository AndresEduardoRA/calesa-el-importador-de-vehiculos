import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { normalizeSearch } from '@/lib/utils'
import type { VehicleState } from '@/types/database'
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
} from '../lib/logistics-filters'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { BoardVehicle } from '../types'

/** Vehículos que trae cada columna. El resto queda detrás de "Ver más". */
export const BOARD_COLUMN_PAGE_SIZE = 50

const MS_PER_DAY = 1000 * 60 * 60 * 24

export interface OperationsBoardData {
  states: VehicleState[]
  /** Pares (from,to) disponibles entre las columnas del tablero. */
  transitions: { from_state_id: string; to_state_id: string }[]
  vehiclesByState: Record<string, BoardVehicle[]>
  /** Total REAL por fase (con los filtros activos), para el badge y el "Ver
   *  más": `vehiclesByState[id].length` puede ser menor si la columna supera
   *  `BOARD_COLUMN_PAGE_SIZE`. */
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
 * Vehículos agrupados por fase logística, para el tablero de operaciones.
 *
 * **Paginado por columna** (`BOARD_COLUMN_PAGE_SIZE`, migración
 * `20260816120000`): antes traía TODAS las filas de todas las fases sin
 * límite, lo que `db-max-rows` de PostgREST truncaba en silencio, y encima
 * hacía un `.in('vehicle_id', …)` con todos esos ids para el historial —
 * medido contra este mismo stack, eso devuelve 414 URI Too Long a partir de
 * ~208 ids. Con el tope, cada columna es una query acotada (`.range()` +
 * `count: 'exact'`) y cada `.in(...)` de acá abajo queda limitado al tamaño
 * de UNA columna, nunca al universo.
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

  const empty: OperationsBoardData = {
    states,
    transitions: [],
    vehiclesByState: {},
    totalByState: {},
    blockedReasons: {},
    canDrag,
    hasAnyAccessibleVehicle: true,
  }
  if (stateIds.length === 0) {
    return empty
  }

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

  const requirementsByState = new Map<
    string,
    { document_type_id: string; name: string }[]
  >()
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

  let advisorOrFilter: string | null = null
  let hasAnyAccessibleVehicle = true
  if (profile.role === 'advisor') {
    const scope = await getAdvisorVehicleScope(supabase, profile.id)
    advisorOrFilter = scope.orFilter
    hasAnyAccessibleVehicle = scope.hasAnyAccessibleVehicle
  }

  // Una fase = una columna = una query acotada a BOARD_COLUMN_PAGE_SIZE. Todo
  // lo que sigue (approvedDocs, leadOwners) queda por-columna, así que ningún
  // `.in(...)` de acá abajo puede superar ese tope.
  const perPhase = await Promise.all(
    states.map(async (state) => {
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
        query = query.or(
          `name.ilike.%${nq}%,lot.ilike.%${nq}%,vin.ilike.%${nq}%`,
        )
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

      query = query
        .order('state_entered_at', { ascending: true, nullsFirst: true })
        .range(0, BOARD_COLUMN_PAGE_SIZE - 1)

      const { data, count } = await query
      const vehicles = (data ?? []).flatMap((v) =>
        v.id != null && v.current_state_id != null
          ? [{ ...v, id: v.id, current_state_id: v.current_state_id }]
          : [],
      )
      const vehicleIds = vehicles.map((v) => v.id)
      const leadIds = [
        ...new Set(
          vehicles.flatMap((v) =>
            v.current_lead_id ? [v.current_lead_id] : [],
          ),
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

      return {
        state,
        vehicles,
        total: count ?? 0,
        approvedDocs: approvedDocs ?? [],
        leadOwners: leadOwners ?? [],
      }
    }),
  )

  const vehiclesByState: Record<string, BoardVehicle[]> = {}
  const totalByState: Record<string, number> = {}
  const blockedReasons: Record<string, Record<string, string>> = {}
  const now = Date.now()

  for (const { state, vehicles, total, approvedDocs, leadOwners } of perPhase) {
    totalByState[state.id] = total

    const approvedTypesByVehicle = new Map<string, Set<string>>()
    for (const row of approvedDocs) {
      const set =
        approvedTypesByVehicle.get(row.vehicle_id) ?? new Set<string>()
      set.add(row.document_type_id)
      approvedTypesByVehicle.set(row.vehicle_id, set)
    }

    const advisorByLead = new Map<string, string>()
    for (const row of leadOwners) {
      const advisor = Array.isArray(row.advisor) ? row.advisor[0] : row.advisor
      if (advisor?.full_name) {
        advisorByLead.set(row.lead_id, advisor.full_name)
      }
    }

    const list: BoardVehicle[] = []
    for (const v of vehicles) {
      const daysInState = Math.floor(
        (now - new Date(v.state_entered_at ?? now).getTime()) / MS_PER_DAY,
      )
      list.push({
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

      const approvedTypes =
        approvedTypesByVehicle.get(v.id) ?? new Set<string>()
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
    vehiclesByState[state.id] = list
  }

  return {
    states,
    transitions,
    vehiclesByState,
    totalByState,
    blockedReasons,
    canDrag,
    hasAnyAccessibleVehicle,
  }
}
