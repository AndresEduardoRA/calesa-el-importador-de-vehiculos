import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { normalizeSearch } from '@/lib/utils'
import type { VehicleState } from '@/types/database'
import { isBoardPhaseState } from '../lib/board-phases'
import type { BoardVehicle } from '../types'

export interface OperationsBoardFilters {
  q?: string | undefined
  /** Bucket de "días en el estado actual" (ver DAYS_IN_STATE_BUCKETS). */
  minDays?: string | undefined
}

export interface OperationsBoardData {
  states: VehicleState[]
  /** Pares (from,to) disponibles entre las columnas del tablero. */
  transitions: { from_state_id: string; to_state_id: string }[]
  vehiclesByState: Record<string, BoardVehicle[]>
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

const MS_PER_DAY = 1000 * 60 * 60 * 24

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / MS_PER_DAY)
}

/**
 * Vehículos agrupados por fase logística, para el tablero de operaciones.
 *
 * Alcance por vehículo: admin/owner ven todo (como
 * `can_access_vehicle_logistics`); un asesor solo ve vehículos de leads a
 * los que tiene acceso o que él mismo registró — se deriva de `leads`
 * (RLS ya la filtra por el rol REAL, no la perspectiva simulada: mismo
 * criterio perspective-blind que `can_access_vehicle_logistics`, que
 * también ignora la perspectiva) en vez de llamar esa función una vez por
 * vehículo.
 */
export async function getOperationsBoardData(
  filters: OperationsBoardFilters,
): Promise<OperationsBoardData> {
  const supabase = await createClient()
  const profile = await requireProfile()
  const canDrag = profile.role === 'admin' || profile.role === 'owner'

  const { data: allStates } = await supabase
    .from('vehicle_states')
    .select('*')
    .order('sort_order')
    .returns<VehicleState[]>()

  const states = (allStates ?? []).filter(isBoardPhaseState)
  const stateIds = states.map((s) => s.id)

  const empty: OperationsBoardData = {
    states,
    transitions: [],
    vehiclesByState: {},
    blockedReasons: {},
    canDrag,
    hasAnyAccessibleVehicle: true,
  }
  if (stateIds.length === 0) {
    return empty
  }

  const { data: transitionsRaw } = await supabase
    .from('vehicle_state_transitions')
    .select('from_state_id, to_state_id')
    .in('from_state_id', stateIds)
    .in('to_state_id', stateIds)
  const transitions = transitionsRaw ?? []

  let vehiclesQuery = supabase
    .from('vehicles')
    .select(
      'id, lot, name, vin, current_state_id, current_lead_id, created_at, created_by',
    )
    .is('deleted_at', null)
    .in('current_state_id', stateIds)

  if (filters.q) {
    const nq = normalizeSearch(filters.q)
    vehiclesQuery = vehiclesQuery.or(
      `name.ilike.%${nq}%,lot.ilike.%${nq}%,vin.ilike.%${nq}%`,
    )
  }

  let hasAnyAccessibleVehicle = true
  if (profile.role === 'advisor') {
    const { data: myLeads } = await supabase.from('leads').select('id')
    const leadIds = (myLeads ?? []).map((l) => l.id)
    const { data: linked } = leadIds.length
      ? await supabase
          .from('vehicle_leads')
          .select('vehicle_id')
          .eq('is_active', true)
          .in('lead_id', leadIds)
      : { data: [] as { vehicle_id: string }[] }
    const linkedIds = (linked ?? []).map((v) => v.vehicle_id)

    const orParts = [`created_by.eq.${profile.id}`]
    if (leadIds.length > 0) {
      orParts.push(`current_lead_id.in.(${leadIds.join(',')})`)
    }
    if (linkedIds.length > 0) {
      orParts.push(`id.in.(${linkedIds.join(',')})`)
    }
    vehiclesQuery = vehiclesQuery.or(orParts.join(','))

    // Sin relación con la fase/búsqueda actual: solo para distinguir "sin
    // acceso a ningún vehículo" de "sin vehículos en esta fase todavía".
    const { count } = await supabase
      .from('vehicles')
      .select('id', { count: 'exact', head: true })
      .is('deleted_at', null)
      .or(orParts.join(','))
    hasAnyAccessibleVehicle = (count ?? 0) > 0
  }

  const { data: vehiclesRaw } = await vehiclesQuery
  const vehicles = vehiclesRaw ?? []
  if (vehicles.length === 0) {
    return { ...empty, hasAnyAccessibleVehicle }
  }
  const vehicleIds = vehicles.map((v) => v.id)
  const leadIdsWithVehicle = [
    ...new Set(
      vehicles.flatMap((v) => (v.current_lead_id ? [v.current_lead_id] : [])),
    ),
  ]

  const [
    { data: history },
    { data: pendingDocs },
    { data: approvedDocs },
    { data: requirements },
    { data: leadOwners },
  ] = await Promise.all([
    supabase
      .from('vehicle_state_history')
      .select('vehicle_id, to_state_id, changed_at')
      .in('vehicle_id', vehicleIds)
      .order('changed_at', { ascending: false }),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'uploaded'),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id, document_type_id')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'approved'),
    supabase
      .from('vehicle_state_requirements')
      .select(
        'state_id, document_type_id, is_blocking, document_type:document_types(name)',
      )
      .in('state_id', stateIds)
      .eq('is_blocking', true),
    leadIdsWithVehicle.length > 0
      ? supabase
          .from('lead_advisors')
          .select(
            'lead_id, advisor:profiles!lead_advisors_advisor_id_fkey(full_name)',
          )
          .in('lead_id', leadIdsWithVehicle)
          .eq('access_type', 'owner')
          .is('revoked_at', null)
      : Promise.resolve({ data: [] as never[] }),
  ])

  // Última entrada al estado ACTUAL de cada vehículo (para "días en el
  // estado"). No alcanza con tomar la fila más reciente de cada vehículo sin
  // más: si `current_state_id` se reasignó alguna vez por fuera de
  // `change_vehicle_state()` (pasó en un par de vehículos de prueba al
  // jubilar estados, ver 20260731100002_logistics_repoint_retired_states.sql,
  // que deliberadamente no tocó el historial), la fila más reciente puede
  // apuntar a un estado viejo que ya no es el actual. Se filtra por
  // `to_state_id === current_state_id` y se cae a `created_at` si ninguna
  // fila coincide.
  const currentStateByVehicle = new Map(
    vehicles.map((v) => [v.id, v.current_state_id]),
  )
  const lastEntryByVehicle = new Map<string, string>()
  for (const row of history ?? []) {
    if (
      !lastEntryByVehicle.has(row.vehicle_id) &&
      row.to_state_id === currentStateByVehicle.get(row.vehicle_id)
    ) {
      lastEntryByVehicle.set(row.vehicle_id, row.changed_at)
    }
  }

  const pendingCountByVehicle = new Map<string, number>()
  for (const row of pendingDocs ?? []) {
    pendingCountByVehicle.set(
      row.vehicle_id,
      (pendingCountByVehicle.get(row.vehicle_id) ?? 0) + 1,
    )
  }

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

  const requirementsByState = new Map<
    string,
    { document_type_id: string; name: string }[]
  >()
  for (const req of requirements ?? []) {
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

  const transitionsFrom = new Map<string, string[]>()
  for (const t of transitions) {
    const list = transitionsFrom.get(t.from_state_id) ?? []
    list.push(t.to_state_id)
    transitionsFrom.set(t.from_state_id, list)
  }

  const vehiclesByState: Record<string, BoardVehicle[]> = {}
  const blockedReasons: Record<string, Record<string, string>> = {}
  const minDays = filters.minDays ? Number(filters.minDays) : null

  for (const v of vehicles) {
    if (!v.current_state_id) {
      continue
    }
    const lastEntry = lastEntryByVehicle.get(v.id) ?? v.created_at
    const daysInState = daysSince(lastEntry)
    if (minDays != null && daysInState < minDays) {
      continue
    }

    const boardVehicle: BoardVehicle = {
      id: v.id,
      lot: v.lot,
      name: v.name,
      vin: v.vin,
      currentStateId: v.current_state_id,
      daysInState,
      pendingDocsCount: pendingCountByVehicle.get(v.id) ?? 0,
      advisorName: v.current_lead_id
        ? (advisorByLead.get(v.current_lead_id) ?? null)
        : null,
    }
    const list = vehiclesByState[v.current_state_id] ?? []
    list.push(boardVehicle)
    vehiclesByState[v.current_state_id] = list

    const approvedTypes = approvedTypesByVehicle.get(v.id) ?? new Set<string>()
    const reasonsForVehicle: Record<string, string> = {}
    for (const toStateId of transitionsFrom.get(v.current_state_id) ?? []) {
      const missing = (requirementsByState.get(toStateId) ?? []).filter(
        (r) => !approvedTypes.has(r.document_type_id),
      )
      if (missing.length > 0) {
        reasonsForVehicle[toStateId] =
          `Falta: ${missing.map((r) => r.name).join(', ')}`
      }
    }
    if (Object.keys(reasonsForVehicle).length > 0) {
      blockedReasons[v.id] = reasonsForVehicle
    }
  }

  return {
    states,
    transitions,
    vehiclesByState,
    blockedReasons,
    canDrag,
    hasAnyAccessibleVehicle,
  }
}
