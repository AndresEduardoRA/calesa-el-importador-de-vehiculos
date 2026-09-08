import { createClient } from '@/lib/supabase/client'
import { computeTransitionBlock } from '../lib/state-transition'
import { isBoardPhaseState } from '../lib/board-phases'
import {
  computeDocumentProgress,
  type DocumentProgress,
} from '../lib/document-progress'
import { deriveLogisticsSteps, type LogisticsStep } from '../lib/stepper-status'
import type { VehicleMargin } from '@/features/vehiculos/queries/vehicle-margin'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type { AforoChannel } from '../types'
import type { VehicleState, VehicleStateHistory } from '@/types/database'

/** Mismo bucket y TTL que `getVehicleLogisticsData` server-side: el checklist
 *  del drawer y el del detalle abren exactamente el mismo archivo firmado. */
const BUCKET = 'vehicle-files'
const SIGNED_URL_TTL_SECONDS = 60 * 60

/** Espejo del default de `app_settings.logistics_stale_days_default` — mismo
 *  fallback que usa `dashboard/queries/admin-operations.ts` para el caso raro
 *  de que la fila `id=1` no exista. */
const STALE_DAYS_FALLBACK = 15

/** Espejo de la interfaz privada `VehicleMarginRpcResult` de
 *  `vehiculos/queries/vehicle-margin.ts` (no exportada): forma cruda del RPC
 *  `get_vehicle_margin`, mismo mapeo snake_case → camelCase que la versión
 *  server-side, acá sobre `Json` en vez de una llamada `server-only`. */
interface VehicleMarginRpcResult {
  quote_id: string | null
  quoted_total_usd: number | null
  sale_id: string | null
  sale_price_usd: number | null
  real_cost_usd: number
  real_external_usd: number
  real_internal_usd: number
  cost_variance_usd: number | null
  margin_usd: number | null
}

const MS_PER_DAY = 1000 * 60 * 60 * 24

export interface LogisticsVehicleDrawerData {
  id: string
  lot: string
  name: string
  vin: string | null
  year: number | null
  /** Fila completa de `vehicle_states`, no una proyección: la consumen
   *  `DocumentChecklistPanel` (`currentState`) y el mini-stepper, que necesitan
   *  `sort_order` para saber qué etapas están todavía bloqueadas. */
  currentState: VehicleState | null
  daysInState: number
  /** Umbral de "trabado" efectivo para el estado actual
   *  (`vehicle_states.stale_after_days` ?? el default global). `0` = opt-out
   *  explícito del estado — nunca se marca trabado. */
  staleThresholdDays: number
  advisorName: string | null
  activeShipment: {
    id: string
    reference: string | null
    carrierName: string | null
    originPortName: string | null
    destinationPortName: string | null
    status: string
    departureAt: string | null
    eta: string | null
  } | null
  activeDeclaration: {
    id: string
    duiNumber: string | null
    aforoChannel: AforoChannel | null
    taxDueDate: string | null
    brokerName: string | null
  } | null
  /** Los pasos del flujo ya derivados con `deriveLogisticsSteps` — la MISMA
   *  función que usa `getVehicleFlow` para el detalle. Ese ensamblador es
   *  `server-only` y no se puede importar acá, pero la derivación en sí es
   *  pura: se rehace el ensamblado, no la lógica. */
  steps: LogisticsStep[]
  /** Documentos del vehículo con su URL firmada, en la misma forma que
   *  `getVehicleLogisticsData` — `DocumentChecklistPanel` asume `created_at`
   *  descendente para resolver cuál es el vigente por tipo. */
  documents: VehicleDocumentRow[]
  /** stateId -> tipos esperados en esa etapa (bloqueantes y no). Alimenta el
   *  checklist; mismo contrato que el campo homónimo de `VehicleLogisticsData`. */
  requirementsByState: Record<string, VehicleDocumentRequirement[]>
  /** Aprobados/esperados hasta la etapa actual inclusive (§2.4.5) — mismo
   *  número que el header de `DocumentChecklistPanel` en el detalle completo. */
  docsProgress: DocumentProgress
  /** Destinos válidos desde el estado actual, con el motivo si están
   *  bloqueados (`computeTransitionBlock`, mismo criterio que el tablero). */
  nextPhases: {
    stateId: string
    name: string
    color: string
    blockedReason: string | null
  }[]
  /** `null` si el RPC rechaza por permiso (`logistics.margin.read`) o no
   *  devuelve datos — mismo criterio que `getVehicleMargin` server-side. */
  margin: VehicleMargin | null
}

/**
 * Todo lo que necesita el drawer de logística, en una sola llamada exportada
 * (varias consultas internas, fetch on demand al abrir — mismo patrón que
 * `fetchShipmentDetail`). Por construcción, si el caller puede ver la fila en
 * la lista o el tablero (ambos ya filtran por alcance server-side), tiene
 * acceso a su logística: no repite `can_access_vehicle_logistics()` acá.
 */
export async function fetchLogisticsVehicleDrawer(
  vehicleId: string,
): Promise<LogisticsVehicleDrawerData | null> {
  const supabase = createClient()

  const [
    { data: vehicle },
    { data: allStates },
    { data: settings },
    { data: allRequirementsRaw },
  ] = await Promise.all([
    supabase
      .from('logistics_vehicles')
      .select(
        'id, lot, name, vin, year, current_state_id, current_lead_id, state_entered_at, active_shipment_id, active_declaration_id',
      )
      .eq('id', vehicleId)
      .maybeSingle(),
    supabase
      .from('vehicle_states')
      .select('*')
      .order('sort_order')
      .returns<VehicleState[]>(),
    supabase
      .from('app_settings')
      .select('logistics_stale_days_default')
      .eq('id', 1)
      .maybeSingle(),
    // Catálogo completo (todos los estados, bloqueantes y no) — tabla chica, sin
    // scope de vehículo. Sirve a las tres cosas a la vez: el progreso de §2.4.5,
    // el checklist por etapa y, filtrando `is_blocking`, los motivos de bloqueo
    // de las próximas fases. Antes había además una consulta acotada a
    // actual+destinos; con el nombre del tipo acá, esa quedó redundante.
    supabase
      .from('vehicle_state_requirements')
      .select(
        'state_id, document_type_id, is_blocking, document_type:document_types(name)',
      ),
  ])
  if (!vehicle) {
    return null
  }

  const states = allStates ?? []
  const stateById = new Map(states.map((s) => [s.id, s]))
  const currentState = vehicle.current_state_id
    ? (stateById.get(vehicle.current_state_id) ?? null)
    : null
  const staleDefault =
    settings?.logistics_stale_days_default ?? STALE_DAYS_FALLBACK
  const staleThresholdDays = currentState?.stale_after_days ?? staleDefault

  const daysInState = Math.floor(
    (Date.now() - new Date(vehicle.state_entered_at ?? Date.now()).getTime()) /
      MS_PER_DAY,
  )

  const [{ data: transitionsRaw }, { data: leadOwner }] = await Promise.all([
    vehicle.current_state_id
      ? supabase
          .from('vehicle_state_transitions')
          .select('to_state_id')
          .eq('from_state_id', vehicle.current_state_id)
      : Promise.resolve({ data: [] as { to_state_id: string }[] }),
    vehicle.current_lead_id
      ? supabase
          .from('lead_advisors')
          .select('advisor:profiles!lead_advisors_advisor_id_fkey(full_name)')
          .eq('lead_id', vehicle.current_lead_id)
          .eq('access_type', 'owner')
          .is('revoked_at', null)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const nextStateIds = (transitionsRaw ?? []).map((t) => t.to_state_id)
  const advisor = leadOwner
    ? Array.isArray(leadOwner.advisor)
      ? leadOwner.advisor[0]
      : leadOwner.advisor
    : null

  const [
    { data: documentsRaw },
    { data: history },
    { data: shipment },
    { data: declaration },
    marginResult,
  ] = await Promise.all([
    // Las 14 columnas de `VehicleDocumentRow`, no dos: el checklist necesita
    // nombre, notas, revisión y archivo para pintar cada fila y abrirla.
    supabase
      .from('vehicle_documents')
      .select(
        'id, document_type_id, status, storage_path, filename, mime_type, size_bytes, issued_at, received_at, reviewed_at, notes, created_at, document_type:document_types(name)',
      )
      .eq('vehicle_id', vehicleId)
      .is('deleted_at', null)
      // `DocumentChecklistPanel` resuelve "el documento vigente de este tipo"
      // tomando el primer match del array: el orden es parte del contrato, no
      // una preferencia de presentación.
      .order('created_at', { ascending: false }),
    // El único dato que este drawer no tenía. Sin él `deriveLogisticsSteps`
    // nunca produce `completo` y el stepper se lee como si el vehículo jamás
    // hubiera avanzado. DESC igual que `getVehicleLogisticsPageData`, porque
    // la derivación toma el primer match por estado = el más reciente.
    supabase
      .from('vehicle_state_history')
      .select('*')
      .eq('vehicle_id', vehicleId)
      .order('changed_at', { ascending: false })
      .returns<VehicleStateHistory[]>(),
    vehicle.active_shipment_id
      ? supabase
          .from('shipments')
          .select(
            'id, reference, status, departure_at, eta, carrier:contact_companies(name), origin_port:ports!shipments_origin_port_id_fkey(name), destination_port:ports!shipments_destination_port_id_fkey(name)',
          )
          .eq('id', vehicle.active_shipment_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    vehicle.active_declaration_id
      ? supabase
          .from('customs_declarations')
          .select(
            'id, dui_number, aforo_channel, tax_due_date, broker:contact_companies(name)',
          )
          .eq('id', vehicle.active_declaration_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.rpc('get_vehicle_margin', { p_vehicle_id: vehicleId }),
  ])

  const docsRaw = documentsRaw ?? []

  // Mismo mapeo que `getVehicleLogisticsData`, acá contra el bucket desde el
  // browser: RLS resuelve la visibilidad igual que server-side.
  const documents: VehicleDocumentRow[] = await Promise.all(
    docsRaw.map(async (d) => {
      let signedUrl: string | null = null
      if (d.storage_path) {
        const { data } = await supabase.storage
          .from(BUCKET)
          .createSignedUrl(d.storage_path, SIGNED_URL_TTL_SECONDS)
        signedUrl = data?.signedUrl ?? null
      }
      const docType = Array.isArray(d.document_type)
        ? d.document_type[0]
        : d.document_type
      return {
        id: d.id,
        document_type_id: d.document_type_id,
        document_type_name: docType?.name ?? 'Documento',
        status: d.status,
        storage_path: d.storage_path,
        filename: d.filename,
        mime_type: d.mime_type,
        size_bytes: d.size_bytes,
        issued_at: d.issued_at,
        received_at: d.received_at,
        reviewed_at: d.reviewed_at,
        notes: d.notes,
        created_at: d.created_at,
        signedUrl,
      }
    }),
  )

  // Dos vistas del mismo catálogo. `requirementsByState` va entero al checklist
  // (bloqueantes y no); `blockingRequirementsByState` filtra `is_blocking`
  // porque un requisito no bloqueante nunca debe leerse como motivo de bloqueo
  // — mismo criterio que `missingRequirementsByState` server-side.
  const requirementsByState: Record<string, VehicleDocumentRequirement[]> = {}
  const blockingRequirementsByState = new Map<
    string,
    { document_type_id: string; name: string }[]
  >()
  for (const req of allRequirementsRaw ?? []) {
    const docType = Array.isArray(req.document_type)
      ? req.document_type[0]
      : req.document_type
    const name = docType?.name ?? 'Documento'

    const list = requirementsByState[req.state_id] ?? []
    list.push({
      documentTypeId: req.document_type_id,
      documentTypeName: name,
      isBlocking: req.is_blocking,
    })
    requirementsByState[req.state_id] = list

    if (req.is_blocking) {
      const blocking = blockingRequirementsByState.get(req.state_id) ?? []
      blocking.push({ document_type_id: req.document_type_id, name })
      blockingRequirementsByState.set(req.state_id, blocking)
    }
  }

  // Próximas fases posibles: mismo cálculo que el tablero
  // (`computeTransitionBlock`), acá con un solo origen (el estado actual).
  const transitionsFrom = new Map<string, Set<string>>(
    vehicle.current_state_id
      ? [[vehicle.current_state_id, new Set(nextStateIds)]]
      : [],
  )
  const approvedTypeIds = new Set(
    docsRaw
      .filter((d) => d.status === 'approved')
      .map((d) => d.document_type_id),
  )

  const stateSortOrder = new Map(
    states.filter(isBoardPhaseState).map((s) => [s.id, s.sort_order]),
  )
  const docsProgress = computeDocumentProgress({
    requirements: allRequirementsRaw ?? [],
    approvedTypeIds,
    stateSortOrder,
    currentSortOrder: vehicle.current_state_id
      ? (stateSortOrder.get(vehicle.current_state_id) ?? null)
      : null,
  })

  const nextPhases = nextStateIds.flatMap((stateId) => {
    const target = stateById.get(stateId)
    if (!target || !vehicle.current_state_id) {
      return []
    }
    return [
      {
        stateId,
        name: target.name,
        color: target.color,
        blockedReason: computeTransitionBlock({
          fromStateId: vehicle.current_state_id,
          toStateId: stateId,
          transitionsFrom,
          requirementsByState: blockingRequirementsByState,
          approvedTypeIds,
        }),
      },
    ]
  })

  // El stepper reusa `deriveLogisticsSteps` verbatim; lo único que se rehace es
  // el ensamblado de sus entradas. `blockedReasons` sale de aplanar las fases
  // ya calculadas, así que el motivo que muestra el paso es literalmente el
  // mismo string que muestra "Próximas fases".
  const steps = deriveLogisticsSteps({
    allStates: states,
    currentState,
    blockedReasons: Object.fromEntries(
      nextPhases.flatMap((phase) =>
        phase.blockedReason ? [[phase.stateId, phase.blockedReason]] : [],
      ),
    ),
    history: history ?? [],
  })

  const shipmentRow = shipment
  const carrier = shipmentRow
    ? Array.isArray(shipmentRow.carrier)
      ? shipmentRow.carrier[0]
      : shipmentRow.carrier
    : null
  const originPort = shipmentRow
    ? Array.isArray(shipmentRow.origin_port)
      ? shipmentRow.origin_port[0]
      : shipmentRow.origin_port
    : null
  const destinationPort = shipmentRow
    ? Array.isArray(shipmentRow.destination_port)
      ? shipmentRow.destination_port[0]
      : shipmentRow.destination_port
    : null

  const declarationRow = declaration
  const broker = declarationRow
    ? Array.isArray(declarationRow.broker)
      ? declarationRow.broker[0]
      : declarationRow.broker
    : null

  const marginRaw =
    marginResult.error || !marginResult.data
      ? null
      : (marginResult.data as unknown as VehicleMarginRpcResult)
  const margin: VehicleMargin | null = marginRaw
    ? {
        quoteId: marginRaw.quote_id,
        quotedTotalUsd: marginRaw.quoted_total_usd,
        saleId: marginRaw.sale_id,
        salePriceUsd: marginRaw.sale_price_usd,
        realCostUsd: marginRaw.real_cost_usd,
        realExternalUsd: marginRaw.real_external_usd,
        realInternalUsd: marginRaw.real_internal_usd,
        costVarianceUsd: marginRaw.cost_variance_usd,
        marginUsd: marginRaw.margin_usd,
      }
    : null

  return {
    id: vehicle.id ?? '',
    lot: vehicle.lot ?? '',
    name: vehicle.name ?? '',
    vin: vehicle.vin,
    year: vehicle.year,
    currentState,
    daysInState,
    staleThresholdDays,
    advisorName: advisor?.full_name ?? null,
    activeShipment: shipmentRow
      ? {
          id: shipmentRow.id,
          reference: shipmentRow.reference,
          carrierName: carrier?.name ?? null,
          originPortName: originPort?.name ?? null,
          destinationPortName: destinationPort?.name ?? null,
          status: shipmentRow.status,
          departureAt: shipmentRow.departure_at,
          eta: shipmentRow.eta,
        }
      : null,
    activeDeclaration: declarationRow
      ? {
          id: declarationRow.id,
          duiNumber: declarationRow.dui_number,
          aforoChannel: declarationRow.aforo_channel as AforoChannel | null,
          taxDueDate: declarationRow.tax_due_date,
          brokerName: broker?.name ?? null,
        }
      : null,
    steps,
    documents,
    requirementsByState,
    docsProgress,
    nextPhases,
    margin,
  }
}
