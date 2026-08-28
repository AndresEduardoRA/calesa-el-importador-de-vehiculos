import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import { getAdvisorVehicleScope } from '../lib/vehicle-scope'
import { getBoardPhaseStates } from './board-states'
import {
  computeDocumentProgress,
  type DocumentProgress,
} from '../lib/document-progress'
import {
  AFORO_NONE,
  DECLARACION_NONE,
  EMBARQUE_NONE,
  LOGISTICS_FILTER_PARAMS,
  parseLogisticsFilters,
  resolveBoardStates,
} from '../lib/logistics-filters'
import type { FilterSearchParams } from '@/lib/filter-params'

export const LOGISTICS_LIST_PAGE_SIZE = 20

const MS_PER_DAY = 1000 * 60 * 60 * 24

export interface LogisticsVehicleRow {
  id: string
  lot: string
  name: string
  vin: string | null
  currentStateId: string
  daysInState: number
  pendingDocsCount: number
  activeShipmentId: string | null
  activeDeclarationId: string | null
  activeDeclarationAforo: string | null
  advisorName: string | null
  docsProgress: DocumentProgress
}

export interface LogisticsVehiclesListData {
  items: LogisticsVehicleRow[]
  total: number
  /** false solo si el asesor no tiene NINGÚN vehículo accesible — distingue
   *  "sin acceso" de "sin vehículos con este filtro todavía", igual que el
   *  tablero. Siempre true para admin/owner. */
  hasAnyAccessibleVehicle: boolean
}

const EMPTY: LogisticsVehiclesListData = {
  items: [],
  total: 0,
  hasAnyAccessibleVehicle: true,
}

/**
 * Vehículos en fase logística, paginados server-side (20/página) sobre la
 * vista `logistics_vehicles` (migración `20260816120000`). Nunca trae el
 * universo: cada llamada es un `.range()` + `count: 'exact'` acotado, y todo
 * `.in('vehicle_id', …)` de acá abajo queda limitado al tamaño de una página
 * — el mismo criterio que rompía el tablero antes de esta vista (ver esa
 * migración para el detalle del 414 de PostgREST).
 *
 * Comparte el filtro con el tablero (`parseLogisticsFilters`,
 * `getOperationsBoardData`): misma URL, mismo resultado visible desde ambas
 * vistas.
 */
export async function getLogisticsVehiclesList(
  searchParams: FilterSearchParams,
  page: number,
): Promise<LogisticsVehiclesListData> {
  const supabase = await createClient()
  const profile = await requireProfile()
  const filters = parseLogisticsFilters(searchParams)
  const q = searchParams[LOGISTICS_FILTER_PARAMS.search]
  const sort = searchParams[LOGISTICS_FILTER_PARAMS.sort]

  // La lista es SOLO logística, igual que el tablero: sin fase elegida, el
  // universo son las fases del tablero (`is_logistics_phase`), no "todos los
  // vehículos" — un vehículo vendido y entregado no tiene lugar acá. Un
  // `?fase=` manipulado a mano que no sea una fase de logística queda vacío,
  // no cae a "todas".
  const boardStates = await getBoardPhaseStates()
  const stateIds = resolveBoardStates(boardStates, filters.fases).map(
    (s) => s.id,
  )
  if (stateIds.length === 0) {
    return EMPTY
  }

  // El recorte por asesor es de qué relación se lee, no un filtro armado acá:
  // la vista `logistics_vehicles_scoped` (`20260823120000`) aplica el mismo
  // predicado en SQL. Antes esto era un `.or()` con todos los ids de sus leads
  // y vínculos, que a partir de ~217 uuids devolvía 414.
  const { relation, hasAnyAccessibleVehicle } = await getAdvisorVehicleScope(
    supabase,
    profile.role,
  )

  const from = (page - 1) * LOGISTICS_LIST_PAGE_SIZE
  const to = from + LOGISTICS_LIST_PAGE_SIZE - 1

  let query = supabase
    .from(relation)
    .select(
      'id, lot, name, vin, current_state_id, current_lead_id, state_entered_at, pending_docs_count, active_shipment_id, active_declaration_id, active_declaration_aforo',
      { count: 'exact' },
    )
    .is('deleted_at', null)
    .in('current_state_id', stateIds)

  if (q) {
    const pattern = quoteFilterValue(
      `%${escapeLikePattern(normalizeSearch(q))}%`,
    )
    query = query.or(
      `name.ilike.${pattern},lot.ilike.${pattern},vin.ilike.${pattern}`,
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

  switch (sort) {
    case 'lote':
      query = query.order('lot', { ascending: true })
      break
    case 'nombre':
      query = query.order('name', { ascending: true })
      break
    default:
      // Default: más antiguo primero — es el orden que sirve al propósito
      // del módulo, ver qué está más trabado.
      query = query.order('state_entered_at', {
        ascending: true,
        nullsFirst: true,
      })
  }
  query = query.range(from, to)

  const { data, count } = await query
  const rows = (data ?? []).flatMap((r) =>
    r.id != null && r.current_state_id != null
      ? [{ ...r, id: r.id, current_state_id: r.current_state_id }]
      : [],
  )

  if (rows.length === 0) {
    return { items: [], total: count ?? 0, hasAnyAccessibleVehicle }
  }

  // Asesor responsable: acotado a los leads de ESTA página (≤20), nunca al
  // universo — mismo criterio que el resto de esta query.
  const leadIds = [
    ...new Set(
      rows.flatMap((r) => (r.current_lead_id ? [r.current_lead_id] : [])),
    ),
  ]
  const { data: leadOwners } =
    leadIds.length > 0
      ? await supabase
          .from('lead_advisors')
          .select(
            'lead_id, advisor:profiles!lead_advisors_advisor_id_fkey(full_name)',
          )
          .in('lead_id', leadIds)
          .eq('access_type', 'owner')
          .is('revoked_at', null)
      : { data: [] as never[] }

  const advisorByLead = new Map<string, string>()
  for (const row of leadOwners ?? []) {
    const advisor = Array.isArray(row.advisor) ? row.advisor[0] : row.advisor
    if (advisor?.full_name) {
      advisorByLead.set(row.lead_id, advisor.full_name)
    }
  }

  // Progreso documental (§2.4.5): igual criterio que el asesor arriba —
  // `vehicle_state_requirements` es un catálogo chico (no escala con la
  // cantidad de vehículos, se trae completo), pero `vehicle_documents` sí es
  // por vehículo, así que va acotado a `vehicleIds` (≤20, ya paginado).
  const vehicleIds = rows.map((r) => r.id)
  const [{ data: requirementsRaw }, { data: approvedDocs }] = await Promise.all(
    [
      supabase
        .from('vehicle_state_requirements')
        .select('state_id, document_type_id'),
      supabase
        .from('vehicle_documents')
        .select('vehicle_id, document_type_id')
        .in('vehicle_id', vehicleIds)
        .eq('status', 'approved')
        .is('deleted_at', null),
    ],
  )

  const stateSortOrder = new Map(boardStates.map((s) => [s.id, s.sort_order]))
  const approvedByVehicle = new Map<string, Set<string>>()
  for (const d of approvedDocs ?? []) {
    const set = approvedByVehicle.get(d.vehicle_id) ?? new Set<string>()
    set.add(d.document_type_id)
    approvedByVehicle.set(d.vehicle_id, set)
  }

  const now = Date.now()
  const items: LogisticsVehicleRow[] = rows.map((r) => ({
    id: r.id,
    lot: r.lot ?? '',
    name: r.name ?? '',
    vin: r.vin,
    currentStateId: r.current_state_id,
    daysInState: Math.floor(
      (now - new Date(r.state_entered_at ?? now).getTime()) / MS_PER_DAY,
    ),
    pendingDocsCount: r.pending_docs_count ?? 0,
    activeShipmentId: r.active_shipment_id,
    activeDeclarationId: r.active_declaration_id,
    activeDeclarationAforo: r.active_declaration_aforo,
    advisorName: r.current_lead_id
      ? (advisorByLead.get(r.current_lead_id) ?? null)
      : null,
    docsProgress: computeDocumentProgress({
      requirements: requirementsRaw ?? [],
      approvedTypeIds: approvedByVehicle.get(r.id) ?? new Set<string>(),
      stateSortOrder,
      currentSortOrder: stateSortOrder.get(r.current_state_id) ?? null,
    }),
  }))

  return { items, total: count ?? 0, hasAnyAccessibleVehicle }
}
