import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import { getAdvisorVehicleScope } from '../lib/vehicle-scope'
import { isBoardPhaseState } from '../lib/board-phases'
import { nextBoardPhase } from '../lib/next-phase'
import {
  computeTransitionBlock,
  nameTransitionBlock,
} from '../lib/state-transition'
import { getBoardTransitionContext } from './transition-context'
import { getBoardPhaseStates, getChainStates } from './board-states'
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
  /** `sort_order` de la fase actual. `null` para una fase jubilada que ya no
   *  está en el catálogo del tablero. Solo se usa para agrupar. */
  stateSortOrder?: number | null
  /** Embarque o DUI al que pertenece, ya resuelto a texto legible — la columna
   *  «Pertenece a». Solo en modo `chain`. */
  groupLabel?: string | null
  /** Destino del camino feliz, ya resuelto. `null` = fin de la cadena o sin
   *  transición hacia adelante — que NO es lo mismo que estar bloqueado. */
  nextState?: { id: string; name: string } | null
  /** Motivo por el que ese salto se rechazaría (`Falta: …`), o `null` si
   *  puede darse. Sale de `computeTransitionBlock`, o sea del mismo orden de
   *  validación que `change_vehicle_state()`. */
  nextBlockedReason?: string | null
}

export interface LogisticsVehiclesListOptions {
  /**
   * `default` = la lista de siempre: las 12 fases del tablero, el orden que
   * pida `?orden=`, y nada más.
   *
   * `chain` = lo que pide La cadena (§B.2), y son cuatro cosas que van juntas
   * porque comparten la misma página ya traída:
   *  · suma las fases JUBILADAS, para el grupo «Fuera de la cadena» (§E.1);
   *  · ordena por fase con desempate TOTAL hasta el `id` — §E.5 avisa que sin
   *    eso el «Cargar 20 más» duplica o saltea filas empatadas —, ignorando
   *    `?orden=` a propósito: agrupar por fase y ordenar por lote son cosas
   *    incompatibles;
   *  · resuelve «Pertenece a» (embarque o DUI) con 2 queries acotadas a la
   *    página;
   *  · resuelve el destino siguiente y su motivo de bloqueo. Va acá y no en el
   *    llamador porque los documentos aprobados de la página ya están traídos
   *    unas líneas más arriba: pedirlos de nuevo sería una segunda lectura de
   *    lo mismo, con el riesgo de que las dos no coincidan.
   */
  mode?: 'default' | 'chain'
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
 * Desde G11 es el ÚNICO motor de listado de vehículos de la feature: La cadena,
 * la hoja de archivos por vehículo y «¿Dónde está?» pasan por acá, con el mismo
 * `parseLogisticsFilters`. Misma URL, mismo resultado desde las tres.
 */
export async function getLogisticsVehiclesList(
  searchParams: FilterSearchParams,
  page: number,
  options: LogisticsVehiclesListOptions = {},
): Promise<LogisticsVehiclesListData> {
  const { mode = 'default' } = options
  const isChain = mode === 'chain'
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
  //
  // `universe: 'chain'` suma las fases JUBILADAS (§E.1). El `stateSortOrder`
  // que alimenta `computeDocumentProgress` sigue saliendo solo de las fases de
  // tablero: un vehículo jubilado tiene que dar 0/0 —que la UI pinta «—»—, y
  // no un checklist inventado.
  const universeStates = isChain
    ? await getChainStates()
    : await getBoardPhaseStates()
  const boardStates = universeStates.filter(isBoardPhaseState)
  const stateIds = resolveBoardStates(universeStates, filters.fases).map(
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
      'id, lot, name, vin, current_state_id, current_lead_id, created_at, state_entered_at, state_sort_order, state_is_active, pending_docs_count, active_shipment_id, active_declaration_id, active_declaration_aforo',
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

  if (isChain) {
    // Orden TOTAL, y el desempate no es cosmético: §E.5 lo marca como la
    // condición para que el «Cargar 20 más» no duplique ni saltee filas con el
    // mismo `state_entered_at`. Misma lección que `fetchBoardColumn`, que ya
    // encadena `created_at` e `id` por el mismo motivo.
    // `state_sort_order` viene de la vista (`20260907170000`): PostgREST no
    // ordena por una columna de otra tabla. Las fases jubiladas lo tienen
    // igual, así que caen a su lugar por `sort_order` y no al final; el grupo
    // «Fuera de la cadena» lo arma la UI, no el ORDER BY.
    query = query
      // `state_is_active` primero: §E.1 quiere el grupo «Fuera de la cadena»
      // AL FINAL, y las tres fases jubiladas tienen sort_order 40/50/60 — o
      // sea, en el medio. Descendente pone `true` antes que `false`.
      .order('state_is_active', { ascending: false, nullsFirst: false })
      .order('state_sort_order', { ascending: true, nullsFirst: false })
      .order('state_entered_at', { ascending: true, nullsFirst: true })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
  } else {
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

  // «Pertenece a» (La cadena): el embarque o la DUI resueltos a texto. Dos
  // `.in()` acotados a los ids DE ESTA PÁGINA (≤20 cada uno), nunca al
  // universo — mismo criterio que el asesor y los documentos de arriba.
  const groupLabelById = new Map<string, string>()
  if (isChain) {
    const shipmentIds = [
      ...new Set(
        rows.flatMap((r) =>
          r.active_shipment_id ? [r.active_shipment_id] : [],
        ),
      ),
    ]
    const declarationIds = [
      ...new Set(
        rows.flatMap((r) =>
          r.active_declaration_id ? [r.active_declaration_id] : [],
        ),
      ),
    ]
    const [{ data: shipments }, { data: declarations }] = await Promise.all([
      shipmentIds.length > 0
        ? supabase
            .from('shipments')
            .select('id, reference')
            .in('id', shipmentIds)
        : Promise.resolve({
            data: [] as { id: string; reference: string | null }[],
          }),
      declarationIds.length > 0
        ? supabase
            .from('customs_declarations')
            .select('id, dui_number')
            .in('id', declarationIds)
        : Promise.resolve({
            data: [] as { id: string; dui_number: string | null }[],
          }),
    ])
    for (const sh of shipments ?? []) {
      if (sh.reference) {
        groupLabelById.set(sh.id, sh.reference)
      }
    }
    for (const d of declarations ?? []) {
      if (d.dui_number) {
        groupLabelById.set(d.id, d.dui_number)
      }
    }
  }

  // Destino siguiente + motivo de bloqueo: dos queries acotadas a los ≤24 ids
  // de fase, las mismas que usa el tablero. `computeTransitionBlock` espeja el
  // orden de validación de `change_vehicle_state()`, así que el motivo que
  // muestra la fila es el que devolvería el servidor si se intentara igual.
  const transitionContext = isChain
    ? await getBoardTransitionContext(
        supabase,
        boardStates.map((s) => s.id),
      )
    : null

  const stateSortOrder = new Map(boardStates.map((s) => [s.id, s.sort_order]))
  const approvedByVehicle = new Map<string, Set<string>>()
  for (const d of approvedDocs ?? []) {
    const set = approvedByVehicle.get(d.vehicle_id) ?? new Set<string>()
    set.add(d.document_type_id)
    approvedByVehicle.set(d.vehicle_id, set)
  }

  const nextFor = (
    stateId: string,
    approvedTypeIds: Set<string>,
  ): Pick<LogisticsVehicleRow, 'nextState' | 'nextBlockedReason'> => {
    if (!transitionContext) {
      return {}
    }
    const target = nextBoardPhase(
      stateId,
      boardStates,
      transitionContext.transitionsFrom,
    )
    if (!target) {
      // Fin de la cadena, o sin transición hacia adelante configurada. No es
      // un bloqueo: no hay a dónde ir, no falta nada.
      return { nextState: null, nextBlockedReason: null }
    }
    const reason = computeTransitionBlock({
      fromStateId: stateId,
      toStateId: target.id,
      transitionsFrom: transitionContext.transitionsFrom,
      requirementsByState: transitionContext.requirementsByState,
      approvedTypeIds,
    })
    return {
      nextState: { id: target.id, name: target.name },
      // Nombra la fase destino en las mismas palabras que `DecisionCard`: lo
      // que frena es lo que pide `target`, no la fase actual.
      nextBlockedReason: nameTransitionBlock(reason, target.name),
    }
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
    stateSortOrder: r.state_sort_order,
    ...nextFor(
      r.current_state_id,
      approvedByVehicle.get(r.id) ?? new Set<string>(),
    ),
    ...(isChain
      ? {
          groupLabel:
            (r.active_shipment_id
              ? groupLabelById.get(r.active_shipment_id)
              : undefined) ??
            (r.active_declaration_id
              ? groupLabelById.get(r.active_declaration_id)
              : undefined) ??
            null,
        }
      : {}),
  }))

  return { items, total: count ?? 0, hasAnyAccessibleVehicle }
}
