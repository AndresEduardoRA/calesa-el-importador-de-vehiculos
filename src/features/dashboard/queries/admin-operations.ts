import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { boliviaToday, parseDateOnly, serializeDateOnly } from '@/lib/dates'
import { computeTransitionBlock } from '@/features/logistica/lib/state-transition'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'

/** Qué le pasa a un vehículo. Una fila puede tener varias señales a la vez. */
export type AdminAlertSignal =
  | { kind: 'blocked'; reasons: string[] }
  | { kind: 'stale'; days: number; threshold: number }
  | { kind: 'eta_due'; eta: string }
  | { kind: 'tax_due'; dueDate: string }

export interface AdminAlertShipment {
  id: string
  reference: string | null
  status: string
  departureAt: string | null
  eta: string | null
  arrivedAt: string | null
}

export interface AdminAlertCustoms {
  id: string
  duiNumber: string | null
  aforoChannel: string | null
  taxDueDate: string | null
}

/**
 * Una fila de la vista de operaciones del admin: un vehículo en fase logística
 * con las cuatro dimensiones que se muestran — objeto (vehículo + estado),
 * viaje (embarque/aduana), antigüedad (`daysInState`) y depende-de
 * (`blockedReasons`).
 */
export interface AdminAlertRow {
  vehicleId: string
  lot: string
  name: string
  stateId: string
  stateName: string
  stateColor: string | null
  /** Antigüedad: días desde la última entrada al estado ACTUAL. */
  daysInState: number
  /** Umbral de antigüedad del estado (`stale_after_days` ?? default). 0 = opt-out. */
  staleThreshold: number
  /** Viaje: embarque activo (`shipment_vehicles.removed_at IS NULL`). */
  shipment: AdminAlertShipment | null
  /** Viaje: declaración de aduana activa. */
  customs: AdminAlertCustoms | null
  /** Depende-de: `toStateId` -> motivo devuelto por `computeTransitionBlock`. */
  blockedReasons: Record<string, string>
  /** `vehicle_documents` en `uploaded` esperando revisión (acción interna). */
  pendingDocsCount: number
  signals: AdminAlertSignal[]
  /** Peso para el orden; ver `buildAdminWorkQueue`. */
  severity: number
}

export interface AdminOperationsData {
  rows: AdminAlertRow[]
  /** false: el usuario no tiene `logistics.read.all` → EmptyState dedicado. */
  hasLogisticsAccess: boolean
  /** true: había más filas con señal que `ALERT_LIMIT`. */
  truncated: boolean
  /** true: había más vehículos en fase logística que `VEHICLE_SCAN_LIMIT`. */
  scanTruncated: boolean
}

// Universo escaneado. Cota dura deliberada: `getOperationsBoardData` no tiene
// ningún `.limit()` y este panel no puede heredar ese costo. Si se excede, la
// UI lo avisa y remite al tablero completo en /logistica.
const VEHICLE_SCAN_LIMIT = 200
// Filas devueltas tras derivar las señales y ordenar por severidad en memoria.
// Los vehículos sin ninguna señal se descartan: acá solo entra lo que pasa algo.
const ALERT_LIMIT = 40
// Ventana de las señales de fecha, en días hacia atrás. Espeja el `>= now() -
// interval '30 days'` de notify_shipment_eta_due() y notify_customs_tax_due():
// más viejo que eso ya no es "por vencer", es historia.
const PAST_WINDOW_DAYS = 30
// Fallback de notify_stalled_logistics_vehicles() cuando app_settings no tiene
// valor. Mismo número que el SQL.
const STALE_DAYS_FALLBACK = 15

const MS_PER_DAY = 1000 * 60 * 60 * 24

// Pesos de severidad. Se suman: un vehículo bloqueado Y trabado ordena por
// encima de uno solo bloqueado.
const SEVERITY_WEIGHT: Record<AdminAlertSignal['kind'], number> = {
  blocked: 4,
  tax_due: 3,
  eta_due: 2,
  stale: 1,
}

/**
 * Días desde `iso`. Espejo de `daysSince` en
 * `logistica/queries/operations-board.ts` y del `extract(day from now() - …)`
 * de `notify_stalled_logistics_vehicles()`: los tres tienen que dar el mismo
 * número o el dashboard contradice a las notificaciones.
 */
function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / MS_PER_DAY)
}

/** Desplaza una fecha `YYYY-MM-DD` en días, sin salir del calendario. */
function shiftDateOnly(dateOnly: string, days: number): string {
  const d = parseDateOnly(dateOnly)
  if (!d) {
    return dateOnly
  }
  d.setDate(d.getDate() + days)
  return serializeDateOnly(d)
}

function firstOf<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null
  }
  return value
}

/**
 * Vehículos en fase logística con las señales que un admin necesita accionar:
 * bloqueo documental, antigüedad en el estado, ETA de embarque y vencimiento de
 * tributos.
 *
 * **Por qué no llama a `getOperationsBoardData`.** Esa query no tiene ningún
 * `.limit()`: trae todos los vehículos de todas las fases más todo su
 * `vehicle_state_history`, y filtra por antigüedad en JS *después*. Acá se
 * replica la lectura con un tope explícito, importando `computeTransitionBlock`
 * en vez de copiarlo — la lógica de bloqueo sigue teniendo un solo dueño.
 *
 * **Alcance.** Sin scoping de asesor a propósito: esta vista solo se renderiza
 * con perspectiva admin/owner, y la RLS (`logistics.read.all`) evalúa el rol
 * real. El chequeo de permiso de acá es simulación de UI, no el candado.
 *
 * Los umbrales de las tres señales de fecha espejan exactamente las funciones
 * de pg_cron que emiten las notificaciones equivalentes
 * (`notify_stalled_logistics_vehicles`, `notify_shipment_eta_due`,
 * `notify_customs_tax_due`), para que el panel y la campanita nunca se
 * contradigan.
 */
export async function getAdminOperations(): Promise<AdminOperationsData> {
  const empty: AdminOperationsData = {
    rows: [],
    hasLogisticsAccess: true,
    truncated: false,
    scanTruncated: false,
  }

  const can = await getEffectivePermissions()
  if (!can.has('logistics.read.all')) {
    return { ...empty, hasLogisticsAccess: false }
  }

  const supabase = await createClient()
  const states = await getBoardPhaseStates()
  const stateIds = states.map((s) => s.id)
  if (stateIds.length === 0) {
    return empty
  }
  const stateById = new Map(states.map((s) => [s.id, s]))

  const [{ data: settings }, { count: totalInPhase }] = await Promise.all([
    supabase
      .from('app_settings')
      .select(
        'logistics_stale_days_default, logistics_eta_warn_days, logistics_tax_due_warn_days',
      )
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('vehicles')
      .select('id', { count: 'exact', head: true })
      .is('deleted_at', null)
      .in('current_state_id', stateIds),
  ])

  const staleDefault =
    settings?.logistics_stale_days_default ?? STALE_DAYS_FALLBACK
  const etaWarnDays = settings?.logistics_eta_warn_days ?? 3
  const taxWarnDays = settings?.logistics_tax_due_warn_days ?? 3

  const { data: vehiclesRaw } = await supabase
    .from('vehicles')
    .select('id, lot, name, current_state_id, created_at')
    .is('deleted_at', null)
    .in('current_state_id', stateIds)
    .order('updated_at', { ascending: false })
    .limit(VEHICLE_SCAN_LIMIT)

  const vehicles = vehiclesRaw ?? []
  const scanTruncated = (totalInPhase ?? 0) > vehicles.length
  if (vehicles.length === 0) {
    return { ...empty, scanTruncated }
  }
  const vehicleIds = vehicles.map((v) => v.id)

  const { data: transitionsRaw } = await supabase
    .from('vehicle_state_transitions')
    .select('from_state_id, to_state_id')
    .in('from_state_id', stateIds)
    .in('to_state_id', stateIds)

  const [
    { data: history },
    { data: pendingDocs },
    { data: approvedDocs },
    { data: requirements },
    { data: shipmentLinks },
    { data: customsLinks },
  ] = await Promise.all([
    supabase
      .from('vehicle_state_history')
      .select('vehicle_id, to_state_id, changed_at')
      .in('vehicle_id', vehicleIds)
      .in('to_state_id', stateIds)
      .order('changed_at', { ascending: false }),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'uploaded')
      .is('deleted_at', null),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id, document_type_id')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'approved')
      .is('deleted_at', null),
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, document_type_id, document_type:document_types(name)')
      .in('state_id', stateIds)
      .eq('is_blocking', true),
    supabase
      .from('shipment_vehicles')
      .select(
        'vehicle_id, shipment:shipments(id, reference, status, departure_at, eta, arrived_at)',
      )
      .in('vehicle_id', vehicleIds)
      .is('removed_at', null),
    supabase
      .from('customs_declaration_vehicles')
      .select(
        'vehicle_id, declaration:customs_declarations(id, dui_number, aforo_channel, tax_due_date)',
      )
      .in('vehicle_id', vehicleIds)
      .is('removed_at', null),
  ])

  // Última entrada al estado ACTUAL de cada vehículo. No alcanza con la fila
  // más reciente: si `current_state_id` se reasignó por fuera de
  // `change_vehicle_state()`, esa fila puede apuntar a un estado viejo. Mismo
  // criterio (y misma caída a `created_at`) que `operations-board.ts`.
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

  const requirementsByState = new Map<
    string,
    { document_type_id: string; name: string }[]
  >()
  for (const req of requirements ?? []) {
    const docType = firstOf(req.document_type)
    const list = requirementsByState.get(req.state_id) ?? []
    list.push({
      document_type_id: req.document_type_id,
      name: docType?.name ?? 'Documento',
    })
    requirementsByState.set(req.state_id, list)
  }

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitionsRaw ?? []) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  const shipmentByVehicle = new Map<string, AdminAlertShipment>()
  for (const link of shipmentLinks ?? []) {
    const s = firstOf(link.shipment)
    if (s) {
      shipmentByVehicle.set(link.vehicle_id, {
        id: s.id,
        reference: s.reference,
        status: s.status,
        departureAt: s.departure_at,
        eta: s.eta,
        arrivedAt: s.arrived_at,
      })
    }
  }

  const customsByVehicle = new Map<string, AdminAlertCustoms>()
  for (const link of customsLinks ?? []) {
    const d = firstOf(link.declaration)
    if (d) {
      customsByVehicle.set(link.vehicle_id, {
        id: d.id,
        duiNumber: d.dui_number,
        aforoChannel: d.aforo_channel,
        taxDueDate: d.tax_due_date,
      })
    }
  }

  const now = Date.now()
  const etaCeiling = now + etaWarnDays * MS_PER_DAY
  const etaFloor = now - PAST_WINDOW_DAYS * MS_PER_DAY
  const today = boliviaToday()
  const taxCeiling = shiftDateOnly(today, taxWarnDays)
  const taxFloor = shiftDateOnly(today, -PAST_WINDOW_DAYS)

  const rows: AdminAlertRow[] = []

  for (const v of vehicles) {
    if (!v.current_state_id) {
      continue
    }
    const state = stateById.get(v.current_state_id)
    if (!state) {
      continue
    }

    const daysInState = daysSince(lastEntryByVehicle.get(v.id) ?? v.created_at)
    const shipment = shipmentByVehicle.get(v.id) ?? null
    const customs = customsByVehicle.get(v.id) ?? null

    // Depende-de. Se itera solo sobre destinos que SÍ tienen transición
    // configurada, así que `computeTransitionBlock` únicamente puede devolver
    // `Falta: …` — su otra rama ('Sin transición configurada…') es inalcanzable
    // por acá, igual que en `operations-board.ts`.
    const approvedTypes = approvedTypesByVehicle.get(v.id) ?? new Set<string>()
    const blockedReasons: Record<string, string> = {}
    for (const toStateId of transitionsFrom.get(v.current_state_id) ?? []) {
      const reason = computeTransitionBlock({
        fromStateId: v.current_state_id,
        toStateId,
        transitionsFrom,
        requirementsByState,
        approvedTypeIds: approvedTypes,
      })
      if (reason) {
        blockedReasons[toStateId] = reason
      }
    }

    const signals: AdminAlertSignal[] = []

    const reasons = [...new Set(Object.values(blockedReasons))]
    if (reasons.length > 0) {
      signals.push({ kind: 'blocked', reasons })
    }

    // `stale_after_days = 0` es opt-out explícito del estado (ver COMMENT de la
    // columna), no "avisar siempre".
    const staleThreshold = state.stale_after_days ?? staleDefault
    if (staleThreshold > 0 && daysInState > staleThreshold) {
      signals.push({
        kind: 'stale',
        days: daysInState,
        threshold: staleThreshold,
      })
    }

    if (
      shipment?.eta != null &&
      (shipment.status === 'planned' || shipment.status === 'in_transit')
    ) {
      const etaMs = new Date(shipment.eta).getTime()
      if (etaMs <= etaCeiling && etaMs >= etaFloor) {
        signals.push({ kind: 'eta_due', eta: shipment.eta })
      }
    }

    if (
      customs?.taxDueDate != null &&
      customs.taxDueDate <= taxCeiling &&
      customs.taxDueDate >= taxFloor
    ) {
      signals.push({ kind: 'tax_due', dueDate: customs.taxDueDate })
    }

    if (signals.length === 0) {
      continue
    }

    rows.push({
      vehicleId: v.id,
      lot: v.lot,
      name: v.name,
      stateId: v.current_state_id,
      stateName: state.name,
      stateColor: state.color,
      daysInState,
      staleThreshold,
      shipment,
      customs,
      blockedReasons,
      pendingDocsCount: pendingCountByVehicle.get(v.id) ?? 0,
      signals,
      severity: signals.reduce((sum, s) => sum + SEVERITY_WEIGHT[s.kind], 0),
    })
  }

  // Orden determinista, sin empates ambiguos: severidad, antigüedad, lote.
  rows.sort(
    (a, b) =>
      b.severity - a.severity ||
      b.daysInState - a.daysInState ||
      a.lot.localeCompare(b.lot),
  )

  return {
    rows: rows.slice(0, ALERT_LIMIT),
    hasLogisticsAccess: true,
    truncated: rows.length > ALERT_LIMIT,
    scanTruncated,
  }
}
