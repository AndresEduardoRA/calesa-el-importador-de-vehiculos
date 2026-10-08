import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import { getAdvisorVehicleScope } from '../lib/vehicle-scope'
import { isBoardPhaseState } from '../lib/board-phases'
import { nextBoardPhase } from '../lib/next-phase'
import { inForceDocumentFilter } from '../lib/document-expiry'
import type { VehicleWaitFact } from '../lib/vehicle-waits'
import type { VehicleFieldPredicate } from '../lib/vehicle-field-status'
import {
  computeTransitionBlock,
  nameTransitionBlock,
  type ApprovedDocumentFacts,
} from '../lib/state-transition'
import { getBoardTransitionContext } from './transition-context'
import {
  getVehicleFieldFacts,
  getVehicleWaitFacts,
} from './vehicle-field-facts'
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
  resolveBoardStates,
  shipmentRefPattern,
} from '../lib/logistics-filters'
import { resolveLogisticsFilters } from './shipment-groups'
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
  /** La referencia del embarque (`vehicle_transport.booking_reference`
   *  recortada) = la clave del grupo de `/logistica/embarques`; `null` si no
   *  tiene. */
  shipmentReference: string | null
  activeDeclarationId: string | null
  activeDeclarationAforo: string | null
  advisorName: string | null
  docsProgress: DocumentProgress
  /** `sort_order` de la fase actual. `null` para una fase jubilada que ya no
   *  está en el catálogo del tablero. Solo se usa para agrupar. */
  stateSortOrder?: number | null
  /** Número de DUI de `activeDeclarationId`, ya resuelto — la columna
   *  «Pertenece a». `null` = la declaración no tiene número (o no se ve).
   *  Solo en modo `chain`. */
  activeDeclarationNumber?: string | null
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
   *  · resuelve el número de DUI de «Pertenece a» con una query acotada a las
   *    declaraciones de la página;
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
  await requireProfile()
  const filters = await resolveLogisticsFilters(searchParams)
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
  const { relation, hasAnyAccessibleVehicle } =
    await getAdvisorVehicleScope(supabase)

  const from = (page - 1) * LOGISTICS_LIST_PAGE_SIZE
  const to = from + LOGISTICS_LIST_PAGE_SIZE - 1

  let query = supabase
    .from(relation)
    .select(
      'id, lot, name, vin, current_state_id, current_lead_id, created_at, state_entered_at, state_sort_order, state_is_active, pending_docs_count, shipment_reference, active_declaration_id, active_declaration_aforo',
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
  if (filters.shipmentRef === EMBARQUE_NONE) {
    query = query.is('shipment_reference', null)
  } else if (filters.shipmentRef) {
    // La vista ya recorta la referencia: `ILIKE` con el valor escapado es una
    // igualdad sin distinguir mayúsculas, como el grupo y como la RPC.
    query = query.ilike(
      'shipment_reference',
      shipmentRefPattern(filters.shipmentRef),
    )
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
  // «Pertenece a» (La cadena): el número de DUI de las declaraciones de ESTA
  // página — un `.in()` acotado a sus ids (≤20), nunca al universo, igual que el
  // asesor y los documentos. La referencia del embarque no pide nada: ya viene
  // en la fila de la vista.
  const declarationIds = isChain
    ? [
        ...new Set(
          rows.flatMap((r) =>
            r.active_declaration_id ? [r.active_declaration_id] : [],
          ),
        ),
      ]
    : []
  const [
    { data: requirementsRaw },
    { data: approvedDocs },
    fieldFactsByVehicle,
    waitFactsByVehicle,
    { data: declarationsRaw },
  ] = await Promise.all([
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, document_type_id, min_files')
      .eq('kind', 'document'),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id, document_type_id, mime_type')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'approved')
      .is('deleted_at', null)
      // Paso 4: un vencido no cuenta (la misma línea que la base en change_vehicle_state).
      .or(inForceDocumentFilter()),
    getVehicleFieldFacts(supabase, vehicleIds),
    // E2: las esperas a repuestos de ESTA página (los mismos ids), con el gate de quien mira.
    getVehicleWaitFacts(supabase, vehicleIds),
    declarationIds.length > 0
      ? supabase
          .from('customs_declarations')
          .select('id, dui_number')
          .in('id', declarationIds)
      : Promise.resolve({
          data: [] as { id: string; dui_number: string | null }[],
        }),
  ])
  const duiNumberById = new Map<string, string>()
  for (const d of declarationsRaw ?? []) {
    if (d.dui_number?.trim()) {
      duiNumberById.set(d.id, d.dui_number.trim())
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
  // Cuenta por tipo, para requisitos con min_files > 1 (A5b): hoy ningún
  // requisito sembrado lo usa, así que docsProgress da el mismo resultado de
  // siempre.
  const approvedCountsByVehicle = new Map<string, Map<string, number>>()
  const approvedFactsByVehicle = new Map<string, ApprovedDocumentFacts[]>()
  for (const d of approvedDocs ?? []) {
    const counts = approvedCountsByVehicle.get(d.vehicle_id) ?? new Map()
    counts.set(d.document_type_id, (counts.get(d.document_type_id) ?? 0) + 1)
    approvedCountsByVehicle.set(d.vehicle_id, counts)

    const facts = approvedFactsByVehicle.get(d.vehicle_id) ?? []
    facts.push({ document_type_id: d.document_type_id, mime_type: d.mime_type })
    approvedFactsByVehicle.set(d.vehicle_id, facts)
  }

  const nextFor = (
    stateId: string,
    approvedDocsForVehicle: ApprovedDocumentFacts[],
    isFieldSet: VehicleFieldPredicate | undefined,
    waits: VehicleWaitFact[] | undefined,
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
      approvedDocs: approvedDocsForVehicle,
      fieldRequirementsByState: transitionContext.fieldRequirementsByState,
      isFieldSet: isFieldSet ?? (() => false),
      ...(waits ? { waits } : {}),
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
    shipmentReference: r.shipment_reference,
    activeDeclarationId: r.active_declaration_id,
    activeDeclarationAforo: r.active_declaration_aforo,
    advisorName: r.current_lead_id
      ? (advisorByLead.get(r.current_lead_id) ?? null)
      : null,
    docsProgress: computeDocumentProgress({
      // El filtro .eq('kind', 'document') ya lo garantiza; este != null solo
      // angosta el tipo (A5a, docs/repuestos-y-flujos.md §2.6).
      requirements: (requirementsRaw ?? []).filter(
        (req): req is typeof req & { document_type_id: string } =>
          req.document_type_id != null,
      ),
      approvedTypeIds: approvedCountsByVehicle.get(r.id) ?? new Map(),
      stateSortOrder,
      currentSortOrder: stateSortOrder.get(r.current_state_id) ?? null,
    }),
    stateSortOrder: r.state_sort_order,
    ...(isChain
      ? {
          activeDeclarationNumber: r.active_declaration_id
            ? (duiNumberById.get(r.active_declaration_id) ?? null)
            : null,
        }
      : {}),
    ...nextFor(
      r.current_state_id,
      approvedFactsByVehicle.get(r.id) ?? [],
      fieldFactsByVehicle.get(r.id),
      waitFactsByVehicle.get(r.id),
    ),
  }))

  return { items, total: count ?? 0, hasAnyAccessibleVehicle }
}
