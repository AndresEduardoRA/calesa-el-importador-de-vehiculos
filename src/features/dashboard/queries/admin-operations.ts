import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import {
  computeTransitionBlock,
  type ApprovedDocumentFacts,
  type DocumentRequirementCheck,
  type FieldRequirementsByState,
} from '@/features/logistica/lib/state-transition'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'
import {
  getVehicleFieldFacts,
  getVehicleWaitFacts,
} from '@/features/logistica/queries/vehicle-field-facts'
import { flowFieldLabel } from '@/features/configuracion/lib/flow-fields'
import { effectiveStaleThreshold } from '@/features/configuracion/lib/stale-policy'
import { getStalePolicy } from '@/features/configuracion/queries/stale-policy'

/** Qué le pasa a un vehículo. Una fila puede tener varias señales a la vez. */
export type AdminAlertSignal =
  | { kind: 'blocked'; reasons: string[] }
  | { kind: 'stale'; days: number; threshold: number }

/**
 * Una fila de la vista de operaciones del admin: un vehículo en fase logística
 * con las tres dimensiones que se muestran — objeto (vehículo + estado),
 * antigüedad (`daysInState`) y depende-de (`blockedReasons`).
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
// UI lo avisa y remite al tablero completo en /logistica. Va como argumento de
// `logistics_admin_operations_facts()`: antes de 20260908130000
// alimentaba un `.order().limit()` en TypeScript y CINCO `.in('vehicle_id',
// <200 uuids>)` de seguimiento, que sobrevivían por poco y por casualidad
// contra el techo de ~8 KiB de línea de request — ver el COMMENT de
// esa función. El RPC resuelve el universo en SQL; acá solo queda el tope.
const VEHICLE_SCAN_LIMIT = 200
// Filas devueltas tras derivar las señales y ordenar por severidad en memoria.
// Los vehículos sin ninguna señal se descartan: acá solo entra lo que pasa algo.
const ALERT_LIMIT = 40

const MS_PER_DAY = 1000 * 60 * 60 * 24

// Pesos de severidad. Se suman: un vehículo bloqueado Y trabado ordena por
// encima de uno solo bloqueado.
const SEVERITY_WEIGHT: Record<AdminAlertSignal['kind'], number> = {
  blocked: 4,
  stale: 1,
}

/**
 * Días desde `iso`. Espejo del `extract(day from now() - …)` de
 * `notify_stalled_logistics_vehicles()`: los dos tienen que dar el mismo número
 * o el dashboard contradice a las notificaciones.
 */
function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / MS_PER_DAY)
}

function firstOf<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null
  }
  return value
}

/**
 * Vehículos en fase logística con las señales que un admin necesita accionar:
 * bloqueo documental y antigüedad en el estado.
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
 * El umbral de antigüedad espeja `notify_stalled_logistics_vehicles()`.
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

  const [
    stalePolicy,
    { data: transitionsRaw },
    { data: requirements },
    { data: fieldRequirements },
  ] = await Promise.all([
    getStalePolicy(),
    // Acotado a las 12 fases de tablero (~12 uuids): no es el `.in()` que
    // reventaba §E.5, ese era el de 200 ids de vehículo que absorbió el RPC.
    supabase
      .from('vehicle_state_transitions')
      .select('from_state_id, to_state_id')
      .in('from_state_id', stateIds)
      .in('to_state_id', stateIds),
    supabase
      .from('vehicle_state_requirements')
      .select(
        'state_id, document_type_id, min_files, max_files, allowed_mime_types, document_type:document_types(name)',
      )
      .in('state_id', stateIds)
      .eq('is_blocking', true)
      .eq('kind', 'document'),
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, field_key, threshold_pct')
      .in('state_id', stateIds)
      .eq('is_blocking', true)
      .eq('kind', 'field'),
  ])

  // El universo (hasta VEHICLE_SCAN_LIMIT vehículos en fase de tablero, los
  // más recientemente actualizados primero) y sus hechos ya unidos —estado,
  // entrada a fase y documentos pendientes/aprobados— resueltos en SQL. Desde
  // 20261005210000 (H19) no trae embarque ni declaración: leían el embarque
  // congelado o no tenían lector. Ver el COMMENT de la función para el porqué:
  // reemplaza cinco `.in('vehicle_id', <200 uuids>)` que sobrevivían por poco
  // y por casualidad contra el techo de línea de request de §E.5.
  const { data: factsRaw } = await supabase.rpc(
    'logistics_admin_operations_facts',
    { p_scan_limit: VEHICLE_SCAN_LIMIT },
  )
  const facts = factsRaw ?? []
  const totalInPhase = facts[0]?.total_in_phase ?? 0
  const scanTruncated = totalInPhase > facts.length
  if (facts.length === 0) {
    return { ...empty, scanTruncated }
  }

  const factVehicleIds = facts.map((f) => f.vehicle_id)
  const [fieldFactsByVehicle, waitFactsByVehicle] = await Promise.all([
    getVehicleFieldFacts(supabase, factVehicleIds),
    // E2: las esperas a repuestos como bloqueo (el admin las ve aunque no lea repuestos:
    // sólo números). Acotado a los ≤ VEHICLE_SCAN_LIMIT ids de arriba, por POST.
    getVehicleWaitFacts(supabase, factVehicleIds),
  ])

  const fieldRequirementsByState: FieldRequirementsByState = new Map()
  for (const req of fieldRequirements ?? []) {
    // El filtro .eq('kind', 'field') ya lo garantiza; este != null solo
    // angosta el tipo (A5b).
    if (req.field_key == null) {
      continue
    }
    const list = fieldRequirementsByState.get(req.state_id) ?? []
    list.push({
      field_key: req.field_key,
      label: flowFieldLabel(req.field_key),
      threshold_pct: req.threshold_pct,
    })
    fieldRequirementsByState.set(req.state_id, list)
  }

  const requirementsByState = new Map<string, DocumentRequirementCheck[]>()
  for (const req of requirements ?? []) {
    // El filtro .eq('kind', 'document') ya lo garantiza; este != null solo
    // angosta el tipo (A5a, docs/repuestos-y-flujos.md §2.6).
    if (req.document_type_id == null) {
      continue
    }
    const docType = firstOf(req.document_type)
    const list = requirementsByState.get(req.state_id) ?? []
    list.push({
      document_type_id: req.document_type_id,
      name: docType?.name ?? 'Documento',
      min_files: req.min_files,
      max_files: req.max_files,
      allowed_mime_types: req.allowed_mime_types,
    })
    requirementsByState.set(req.state_id, list)
  }

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitionsRaw ?? []) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  const rows: AdminAlertRow[] = []

  for (const f of facts) {
    if (!f.current_state_id) {
      continue
    }
    const state = stateById.get(f.current_state_id)
    if (!state) {
      continue
    }

    const daysInState = daysSince(f.state_entered_at ?? f.created_at)
    // Depende-de. Se itera solo sobre destinos que SÍ tienen transición
    // configurada, así que `computeTransitionBlock` únicamente puede devolver
    // `Falta: …` — su otra rama ('Sin transición configurada…') es inalcanzable
    // por acá, igual que en `operations-board.ts`.
    // `logistics_admin_operations_facts()` sólo trae `document_type_id`
    // DISTINCT por vehículo (sin mime_type ni cuántos) — mime_type: null
    // cuenta para cualquier `allowed_mime_types` (igual que un documento
    // viejo sin ese dato, ver docs/DECISIONES.md A5b), así que esto nunca
    // rechaza de más; sólo podría no detectar un tope excedido o una
    // cantidad insuficiente, que hoy ningún requisito sembrado ejercita.
    const approvedDocs: ApprovedDocumentFacts[] = (
      f.approved_document_type_ids ?? []
    ).map((document_type_id) => ({ document_type_id, mime_type: null }))
    const blockedReasons: Record<string, string> = {}
    for (const toStateId of transitionsFrom.get(f.current_state_id) ?? []) {
      const reason = computeTransitionBlock({
        fromStateId: f.current_state_id,
        toStateId,
        transitionsFrom,
        requirementsByState,
        approvedDocs,
        fieldRequirementsByState,
        isFieldSet: fieldFactsByVehicle.get(f.vehicle_id) ?? (() => false),
        ...(waitFactsByVehicle.has(f.vehicle_id)
          ? { waits: waitFactsByVehicle.get(f.vehicle_id)! }
          : {}),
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

    // Cero es «sin alerta»: `stale_after_days = 0` (opt-out explícito del estado,
    // ver COMMENT de la columna, no "avisar siempre") o la alerta por demora del
    // flujo apagada. Lo decide `effectiveStaleThreshold`, el espejo de
    // `flow_stale_threshold()` que usa el cron.
    const staleThreshold = effectiveStaleThreshold(
      stalePolicy,
      state.stale_after_days,
    )
    if (staleThreshold > 0 && daysInState > staleThreshold) {
      signals.push({
        kind: 'stale',
        days: daysInState,
        threshold: staleThreshold,
      })
    }

    if (signals.length === 0) {
      continue
    }

    rows.push({
      vehicleId: f.vehicle_id,
      lot: f.lot,
      name: f.name,
      stateId: f.current_state_id,
      stateName: state.name,
      stateColor: state.color,
      daysInState,
      staleThreshold,
      blockedReasons,
      pendingDocsCount: f.pending_docs_count ?? 0,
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
