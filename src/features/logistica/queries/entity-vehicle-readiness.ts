import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { computeTransitionBlock } from '../lib/state-transition'
import { missingDocsLabel } from '../lib/inbox-buckets'
import { nextBoardPhase } from '../lib/next-phase'
import { getBoardTransitionContext } from './transition-context'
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
 * `shipment-vehicle-readiness.ts` mezclado con el flete; G8 necesitaba lo
 * mismo para declaraciones, y copiarlo habría dejado dos versiones de la
 * misma nota. Lo que cambia por entidad —flete prorrateado, tributos
 * imputados— lo resuelve cada llamante y lo agrega como columna suya.
 *
 * **Los requisitos `is_blocking = false` no entran acá.**
 * `getBoardTransitionContext` filtra `.eq('is_blocking', true)`, así que los 5
 * requisitos que sembró G3 —todos no bloqueantes— cuentan para el medidor
 * documental y **no** pueden hacer que un vehículo se rechace en el lote. Es la
 * misma asimetría que documenta §C.4.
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

  const [transitionContext, { data: approvedDocs }] = await Promise.all([
    getBoardTransitionContext(
      supabase,
      boardStates.map((s) => s.id),
    ),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id, document_type_id')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'approved')
      .is('deleted_at', null),
  ])

  const approvedByVehicle = new Map<string, Set<string>>()
  for (const d of approvedDocs ?? []) {
    const set = approvedByVehicle.get(d.vehicle_id) ?? new Set<string>()
    set.add(d.document_type_id)
    approvedByVehicle.set(d.vehicle_id, set)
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
      // Fin de la cadena, o fase jubilada (§E.1). `null` NO es "bloqueado":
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
      approvedTypeIds: approvedByVehicle.get(v.vehicleId) ?? new Set<string>(),
    })
    out.set(v.vehicleId, {
      nextState: { id: target.id, name: target.name },
      blockedReason: reason,
      // `computeTransitionBlock` devuelve `Falta: A, B`; el prototipo redacta
      // `Faltan A y B`. `missingDocsLabel` es la misma pluralización que usa
      // la Bandeja, así que las dos pantallas dicen lo mismo del mismo hecho.
      note: reason == null ? 'Listo para avanzar' : prettyReason(reason),
      noteTone: reason == null ? 'pine' : 'rust',
    })
  }

  return out
}

/** `Falta: A, B` → `Faltan A y B`. Cualquier otro motivo pasa tal cual. */
function prettyReason(reason: string): string {
  if (!reason.startsWith('Falta: ')) {
    return reason
  }
  return missingDocsLabel(
    reason
      .slice('Falta: '.length)
      .split(', ')
      .filter((n) => n.length > 0),
  )
}
