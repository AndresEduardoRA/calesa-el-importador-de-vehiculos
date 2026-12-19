import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  computeTransitionBlock,
  nameTransitionBlock,
  type ApprovedDocumentFacts,
} from '../lib/state-transition'
import { nextBoardPhase } from '../lib/next-phase'
import { inForceDocumentFilter } from '../lib/document-expiry'
import { getBoardTransitionContext } from './transition-context'
import {
  getVehicleFieldFacts,
  getVehicleWaitFacts,
} from './vehicle-field-facts'
import type { VehicleState } from '@/types/database'

/** Lo que la fila de la tabla necesita más allá de `EntityVehicleRow`. */
export interface EntityVehicleReadiness {
  /** Destino del camino feliz, o `null` si no hay ninguno. */
  nextState: { id: string; name: string } | null
  /** Motivo por el que NO puede avanzar, o `null` si puede. */
  blockedReason: string | null
  /** La columna «Nota» del prototipo, ya redactada. */
  note: string
  /** Cómo pintarla: verde puede, rojo no, gris no aplica. */
  noteTone: 'pine' | 'rust' | 'muted'
}

/**
 * Para los vehículos de UNA entidad de operación masiva (embarque o
 * declaración): a qué fase avanzarían y si algo los frena.
 *
 * **Por qué no reimplementa nada.** El destino sale de `nextBoardPhase()` y el
 * motivo de bloqueo de `computeTransitionBlock()`, compuestos igual que
 * `nextFor()` en `logistics-vehicles-list.ts` — así la nota que muestra la fila
 * es exactamente el motivo que devolvería el servidor si se intentara igual, y
 * el copy del pie de selección no puede prometer un destino distinto del que
 * el preview del lote va a validar.
 *
 * **Es entidad-agnóstico a propósito.** Hasta G7 esto vivía dentro de
 * `shipment-group-readiness.ts` (entonces del embarque) mezclado con el flete; G8 necesitaba lo
 * mismo para declaraciones, y copiarlo habría dejado dos versiones de la
 * misma nota. Lo que cambia por entidad —flete prorrateado, tributos
 * imputados— lo resuelve cada llamante y lo agrega como columna suya.
 *
 * **Los requisitos `is_blocking = false` no entran acá.**
 * `getBoardTransitionContext` filtra `.eq('is_blocking', true)`, así que los 5
 * requisitos que sembró G3 —todos no bloqueantes— cuentan para el medidor
 * documental y **no** pueden hacer que un vehículo se rechace en el lote. Es la
 * misma asimetría que documenta `transition-context.ts`.
 *
 * **Escala**: `vehicles` son los de una sola entidad —un conjunto chico y
 * cerrado—, así que los `.in()` de seguimiento están acotados a él.
 */
export async function getEntityVehiclesReadiness(
  vehicles: { vehicleId: string; currentStateId: string | null }[],
  boardStates: VehicleState[],
): Promise<Map<string, EntityVehicleReadiness>> {
  const out = new Map<string, EntityVehicleReadiness>()
  if (vehicles.length === 0) {
    return out
  }

  const supabase = await createClient()
  const vehicleIds = vehicles.map((v) => v.vehicleId)

  const [
    transitionContext,
    { data: approvedDocs },
    fieldFactsByVehicle,
    waitFactsByVehicle,
  ] = await Promise.all([
    getBoardTransitionContext(
      supabase,
      boardStates.map((s) => s.id),
    ),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id, document_type_id, mime_type')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'approved')
      .is('deleted_at', null)
      // Paso 4: un vencido no cuenta (la misma línea que la base en change_vehicle_state).
      .or(inForceDocumentFilter()),
    getVehicleFieldFacts(supabase, vehicleIds),
    // E2: las esperas a repuestos de los vehículos de ESTA entidad.
    getVehicleWaitFacts(supabase, vehicleIds),
  ])

  const approvedByVehicle = new Map<string, ApprovedDocumentFacts[]>()
  for (const d of approvedDocs ?? []) {
    const list = approvedByVehicle.get(d.vehicle_id) ?? []
    list.push({ document_type_id: d.document_type_id, mime_type: d.mime_type })
    approvedByVehicle.set(d.vehicle_id, list)
  }

  for (const v of vehicles) {
    if (!v.currentStateId) {
      out.set(v.vehicleId, {
        nextState: null,
        blockedReason: 'El vehículo no tiene un estado actual.',
        note: 'Sin fase actual',
        noteTone: 'rust',
      })
      continue
    }
    const target = nextBoardPhase(
      v.currentStateId,
      boardStates,
      transitionContext.transitionsFrom,
    )
    if (!target) {
      // Fin de la cadena, o fase jubilada. `null` NO es "bloqueado":
      // no hay a dónde ir, no falta nada.
      out.set(v.vehicleId, {
        nextState: null,
        blockedReason: null,
        note: '—',
        noteTone: 'muted',
      })
      continue
    }
    const reason = computeTransitionBlock({
      fromStateId: v.currentStateId,
      toStateId: target.id,
      transitionsFrom: transitionContext.transitionsFrom,
      requirementsByState: transitionContext.requirementsByState,
      approvedDocs: approvedByVehicle.get(v.vehicleId) ?? [],
      fieldRequirementsByState: transitionContext.fieldRequirementsByState,
      isFieldSet: fieldFactsByVehicle.get(v.vehicleId) ?? (() => false),
      ...(waitFactsByVehicle.has(v.vehicleId)
        ? { waits: waitFactsByVehicle.get(v.vehicleId)! }
        : {}),
    })
    // Nombra la fase destino en las mismas palabras que `DecisionCard`: lo
    // que frena es lo que pide `target`, no la fase actual.
    const namedReason = nameTransitionBlock(reason, target.name)
    out.set(v.vehicleId, {
      nextState: { id: target.id, name: target.name },
      blockedReason: reason,
      note: namedReason ?? 'Listo para avanzar',
      noteTone: reason == null ? 'pine' : 'rust',
    })
  }

  return out
}
