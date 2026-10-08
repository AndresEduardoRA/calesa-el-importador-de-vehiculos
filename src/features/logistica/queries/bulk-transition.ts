import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { flowFieldLabel } from '@/features/configuracion/lib/flow-fields'
import {
  computeTransitionBlock,
  type ApprovedDocumentFacts,
  type DocumentRequirementCheck,
  type FieldRequirementsByState,
} from '../lib/state-transition'
import { inForceDocumentFilter } from '../lib/document-expiry'
import {
  getVehicleFieldFacts,
  getVehicleWaitFacts,
} from './vehicle-field-facts'
import type {
  BulkTransitionPreviewRow,
  BulkTransitionVehicleInput,
} from '../types'

/**
 * Las dos lecturas del cambio de estado en lote, compartidas por embarques y
 * declaraciones.
 *
 * **Por qué existen acá y no en cada action.** Un archivo `'use server'` solo
 * puede exportar funciones async, así que hasta G7 la única forma de
 * compartir esto era copiarlo — y se copió: `previewCustomsTransition` era un
 * clon de `previewShipmentTransition` que se quedó atrás cuando G7 le agregó
 * la relectura de estado. El resultado fue que `fromStateId` viajaba desde el
 * cliente en un lado y desde la BD en el otro, con el mismo nombre y el mismo
 * comentario, sin que nada lo delatara. Con las lecturas en un módulo propio
 * las dos actions no pueden divergir otra vez.
 *
 * Va en `queries/` y no en `lib/` porque hace I/O, y no en `actions/` porque
 * no es un punto de entrada: las actions siguen siendo las dueñas de su
 * `revalidatePath`, que es lo único que de verdad cambia entre las dos.
 */

/** La fase actual de cada vehículo, releída de la BD. */
export interface LiveVehicleState {
  stateId: string | null
  stateName: string | null
}

/**
 * Relee la fase actual, acotado a los ids del lote —que ya es un subconjunto
 * de una página, así que el `.in()` no es de los de §E.5—.
 */
export async function readLiveVehicleStates(
  supabase: SupabaseClient<Database>,
  vehicleIds: string[],
): Promise<Map<string, LiveVehicleState>> {
  const out = new Map<string, LiveVehicleState>()
  if (vehicleIds.length === 0) {
    return out
  }
  const { data } = await supabase
    .from('vehicles')
    .select(
      'id, current_state_id, current_state:vehicle_states!vehicles_current_state_fk(name)',
    )
    .in('id', vehicleIds)
  for (const v of data ?? []) {
    const state = Array.isArray(v.current_state)
      ? v.current_state[0]
      : v.current_state
    out.set(v.id, {
      stateId: v.current_state_id,
      stateName: state?.name ?? null,
    })
  }
  return out
}

/**
 * Los ids del lote que quien llama tiene a su ALCANCE (`can_access_vehicle_logistics`:
 * `logistics.read.all`, o un vehículo propio). Lo piden los dos lotes de fase de la sección
 * (embarque y declaración) antes de llamar a `change_vehicle_state()`, que no mira el alcance
 * cuando el permiso sale de `logistics.state.transition.any` (H20, anotado en
 * docs/auditoria-coherencia.md y sin arreglar en la base). Desde que la sección se abre por clave
 * (H11) la pantalla sólo ofrece vehículos del alcance; esto cierra el mismo camino para un id que
 * llegue armado a mano a la action.
 *
 * Primero una consulta a `logistics_vehicles_scoped` (los propios, acotada a los ids del lote);
 * la RPC sólo para los que no salieron de ahí, que son los que puede sumar `read.all`.
 */
export async function readVehiclesInScope(
  supabase: SupabaseClient<Database>,
  vehicleIds: readonly string[],
): Promise<Set<string>> {
  const inScope = new Set<string>()
  if (vehicleIds.length === 0) {
    return inScope
  }
  const { data } = await supabase
    .from('logistics_vehicles_scoped')
    .select('id')
    .in('id', [...vehicleIds])
  for (const row of data ?? []) {
    if (row.id != null) {
      inScope.add(row.id)
    }
  }
  const rest = vehicleIds.filter((id) => !inScope.has(id))
  const checks = await Promise.all(
    rest.map(async (id) => {
      const { data: access } = await supabase.rpc(
        'can_access_vehicle_logistics',
        { p_vehicle_id: id },
      )
      return access === true ? id : null
    }),
  )
  for (const id of checks) {
    if (id != null) {
      inScope.add(id)
    }
  }
  return inScope
}

/** El rechazo de un vehículo del lote que quien llama no tiene a su alcance. */
export const OUT_OF_SCOPE_ERROR = 'Este vehículo no está a tu alcance.'

/**
 * **La guarda de concurrencia optimista, en un solo lugar.**
 *
 * `change_vehicle_state()` no tiene token de concurrencia: valida contra el
 * estado que encuentra, no contra el que el llamante creía. Con dos pestañas
 * sobre el mismo vehículo eso da dos finales, y el segundo es el malo:
 *
 *  · si la arista inversa NO existe, el RPC falla con «Transición no permitida
 *    entre esos estados» — cierto pero indescifrable para quien lo lee;
 *  · si SÍ existe (el grafo no es una línea: «En patio» tiene 6 salidas), el
 *    RPC **acepta** y mueve el vehículo hacia atrás, en silencio.
 *
 * Devuelve el motivo del rechazo, o `null` si se puede seguir. Es una
 * comprobación de UI, no un candado: entre el `select` y el `rpc` sigue
 * habiendo una ventana. Cierra el caso real —una persona con dos pestañas— y
 * deja el resto donde ya estaba, en el rechazo del servidor.
 *
 * Si el vehículo **no está** en el mapa (la RLS lo esconde, o se borró) la
 * guarda se saltea a propósito y decide el servidor: negar acá convertiría un
 * problema de permisos en un mensaje de concurrencia que no es cierto.
 */
export function concurrencyConflict(
  live: LiveVehicleState | undefined,
  fromStateId: string | null,
): string | null {
  if (!live || live.stateId === fromStateId) {
    return null
  }
  return `Otro usuario ya lo movió a «${live.stateName ?? 'otra fase'}». No se tocó.`
}

/**
 * Previsualiza un cambio de estado en lote SIN ejecutar nada: para cada
 * vehículo, determina si la transición a `toStateId` pasaría — mismas reglas
 * que `change_vehicle_state()` en lo que se puede anticipar sin llamarlo
 * (transición configurada + requisitos documentales **bloqueantes**; ver
 * `computeTransitionBlock`, compartido con el tablero).
 *
 * Los requisitos `is_blocking = false` no entran: `.eq('is_blocking', true)`
 * lo garantiza acá igual que en `getBoardTransitionContext`. Es la asimetría
 * de §C.4 — bloqueante es precondición para ENTRAR a una fase, esperado es
 * checklist de las ya alcanzadas—, y por eso los 5 requisitos que sembró G3
 * no pueden rechazar a nadie en un lote.
 */
export async function buildBulkTransitionPreview(
  supabase: SupabaseClient<Database>,
  vehicles: BulkTransitionVehicleInput[],
  toStateId: string,
): Promise<BulkTransitionPreviewRow[]> {
  if (vehicles.length === 0) {
    return []
  }
  const vehicleIds = vehicles.map((v) => v.id)

  // La fase actual se RELEE de la BD en vez de confiar en el `currentStateId`
  // que mandó el cliente: entre que la página se renderizó y el usuario abrió
  // el modal pudieron pasar minutos, y otra pestaña pudo mover el vehículo.
  const liveStates = await readLiveVehicleStates(supabase, vehicleIds)
  const fromStateOf = (v: BulkTransitionVehicleInput): string | null =>
    liveStates.get(v.id)?.stateId ?? null

  const fromStateIds = [
    ...new Set(
      vehicles.flatMap((v) => {
        const from = fromStateOf(v)
        return from ? [from] : []
      }),
    ),
  ]

  const [
    { data: transitions },
    { data: requirements },
    { data: fieldRequirements },
    { data: approvedDocs },
    fieldFactsByVehicle,
    waitFactsByVehicle,
  ] = await Promise.all([
    fromStateIds.length > 0
      ? supabase
          .from('vehicle_state_transitions')
          .select('from_state_id, to_state_id')
          .in('from_state_id', fromStateIds)
          .eq('to_state_id', toStateId)
      : Promise.resolve({
          data: [] as { from_state_id: string; to_state_id: string }[],
        }),
    supabase
      .from('vehicle_state_requirements')
      .select(
        'document_type_id, min_files, max_files, allowed_mime_types, document_type:document_types(name)',
      )
      .eq('state_id', toStateId)
      .eq('is_blocking', true)
      .eq('kind', 'document'),
    supabase
      .from('vehicle_state_requirements')
      .select('field_key, threshold_pct')
      .eq('state_id', toStateId)
      .eq('is_blocking', true)
      .eq('kind', 'field'),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id, document_type_id, mime_type')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'approved')
      .is('deleted_at', null)
      // Paso 4: un vencido no cuenta (la misma línea que la base en change_vehicle_state).
      .or(inForceDocumentFilter()),
    getVehicleFieldFacts(supabase, vehicleIds),
    // E2: las esperas a repuestos de los vehículos del lote (el mismo gate que la base).
    getVehicleWaitFacts(supabase, vehicleIds),
  ])

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitions ?? []) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  const requirementsByState = new Map<string, DocumentRequirementCheck[]>()
  // El filtro .eq('kind', 'document') ya lo garantiza; este != null solo
  // angosta el tipo (A5a, docs/repuestos-y-flujos.md §2.6).
  const reqList = (requirements ?? [])
    .filter(
      (r): r is typeof r & { document_type_id: string } =>
        r.document_type_id != null,
    )
    .map((r) => {
      const docType = Array.isArray(r.document_type)
        ? r.document_type[0]
        : r.document_type
      return {
        document_type_id: r.document_type_id,
        name: docType?.name ?? 'Documento',
        min_files: r.min_files,
        max_files: r.max_files,
        allowed_mime_types: r.allowed_mime_types,
      }
    })
  if (reqList.length > 0) {
    requirementsByState.set(toStateId, reqList)
  }

  const fieldRequirementsByState: FieldRequirementsByState = new Map()
  const fieldReqList = (fieldRequirements ?? [])
    .filter(
      (r): r is { field_key: string; threshold_pct: number | null } =>
        r.field_key != null,
    )
    .map((r) => ({
      field_key: r.field_key,
      label: flowFieldLabel(r.field_key),
      threshold_pct: r.threshold_pct,
    }))
  if (fieldReqList.length > 0) {
    fieldRequirementsByState.set(toStateId, fieldReqList)
  }

  const approvedByVehicle = new Map<string, ApprovedDocumentFacts[]>()
  for (const row of approvedDocs ?? []) {
    const list = approvedByVehicle.get(row.vehicle_id) ?? []
    list.push({
      document_type_id: row.document_type_id,
      mime_type: row.mime_type,
    })
    approvedByVehicle.set(row.vehicle_id, list)
  }

  return vehicles.map((v) => {
    const fromStateId = fromStateOf(v)
    if (!fromStateId) {
      return {
        vehicleId: v.id,
        lot: v.lot,
        name: v.name,
        currentStateName: v.currentStateName,
        fromStateId: null,
        blocked: true,
        reason: 'El vehículo no tiene un estado actual.',
      }
    }
    const reason = computeTransitionBlock({
      fromStateId,
      toStateId,
      transitionsFrom,
      requirementsByState,
      approvedDocs: approvedByVehicle.get(v.id) ?? [],
      fieldRequirementsByState,
      isFieldSet: fieldFactsByVehicle.get(v.id) ?? (() => false),
      ...(waitFactsByVehicle.has(v.id)
        ? { waits: waitFactsByVehicle.get(v.id)! }
        : {}),
    })
    return {
      vehicleId: v.id,
      lot: v.lot,
      name: v.name,
      currentStateName: v.currentStateName,
      fromStateId,
      blocked: reason != null,
      reason,
    }
  })
}
