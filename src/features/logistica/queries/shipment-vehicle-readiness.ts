import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { computeTransitionBlock } from '../lib/state-transition'
import { missingDocsLabel } from '../lib/inbox-buckets'
import { nextBoardPhase } from '../lib/next-phase'
import { getBoardTransitionContext } from './operations-board'
import type { VehicleState } from '@/types/database'

/** El prefijo con el que `prorateShipmentFreight` firma la nota del gasto. */
const FREIGHT_NOTE_PREFIX = 'Prorrateo de flete del embarque '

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
  /** Flete prorrateado de ESTE embarque, en la moneda del gasto. `null` si
   *  todavía no se prorrateó. */
  freight: { amount: number; currency: string } | null
}

/**
 * Para los vehículos de UN embarque: a qué fase avanzarían, si algo los frena,
 * y cuánto flete se les imputó.
 *
 * **Por qué no reimplementa nada.** El destino sale de `nextBoardPhase()` y el
 * motivo de bloqueo de `computeTransitionBlock()`, compuestos igual que
 * `nextFor()` en `logistics-vehicles-list.ts` — así la nota que muestra la fila
 * es exactamente el motivo que devolvería el servidor si se intentara igual, y
 * el copy del pie de selección no puede prometer un destino distinto del que
 * el preview del lote va a validar.
 *
 * **Los requisitos `is_blocking = false` no entran acá.**
 * `getBoardTransitionContext` filtra `.eq('is_blocking', true)`, así que los 5
 * requisitos que sembró G3 —todos no bloqueantes— cuentan para el medidor
 * documental y **no** pueden hacer que un vehículo se rechace en el lote. Es la
 * misma asimetría que documenta §C.4: bloqueante es precondición para entrar a
 * una fase, esperado es checklist de las ya alcanzadas.
 *
 * **Escala**: `vehicleIds` son los vehículos de un embarque —una página ya
 * acotada—, así que los tres `.in()` de seguimiento están acotados a ella, como
 * manda la regla del proyecto. No es el caso del `.in()` sin cota de §E.5.
 */
export async function getShipmentVehiclesReadiness(
  shipmentId: string,
  shipmentReference: string | null,
  vehicles: { vehicleId: string; currentStateId: string | null }[],
  boardStates: VehicleState[],
): Promise<Map<string, EntityVehicleReadiness>> {
  const out = new Map<string, EntityVehicleReadiness>()
  if (vehicles.length === 0) {
    return out
  }

  const supabase = await createClient()
  const vehicleIds = vehicles.map((v) => v.vehicleId)

  const [transitionContext, { data: approvedDocs }, { data: expenses }] =
    await Promise.all([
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
      // `vehicle_expenses` NO tiene `shipment_id`: el único rastro del embarque
      // es el texto de la nota que escribe `prorateShipmentFreight`. Se filtra
      // por ese prefijo y se desempata en TS contra `reference ?? id`, que es
      // lo que esa action interpola. Es una heurística, no una FK — si el
      // embarque se renombró después de prorratear, la columna cae a «—», que
      // es preferible a atribuirle el flete de otro.
      supabase
        .from('vehicle_expenses')
        .select('vehicle_id, amount, currency, notes')
        .in('vehicle_id', vehicleIds)
        .is('deleted_at', null)
        .like('notes', `${FREIGHT_NOTE_PREFIX}%`),
    ])

  const approvedByVehicle = new Map<string, Set<string>>()
  for (const d of approvedDocs ?? []) {
    const set = approvedByVehicle.get(d.vehicle_id) ?? new Set<string>()
    set.add(d.document_type_id)
    approvedByVehicle.set(d.vehicle_id, set)
  }

  const freightByVehicle = new Map<
    string,
    { amount: number; currency: string }
  >()
  const mine = `${FREIGHT_NOTE_PREFIX}${shipmentReference ?? shipmentId}`
  for (const e of expenses ?? []) {
    if (e.notes == null || !e.notes.startsWith(mine)) {
      continue
    }
    const prev = freightByVehicle.get(e.vehicle_id)
    freightByVehicle.set(e.vehicle_id, {
      amount: (prev?.amount ?? 0) + Number(e.amount ?? 0),
      currency: e.currency,
    })
  }

  for (const v of vehicles) {
    const freight = freightByVehicle.get(v.vehicleId) ?? null
    if (!v.currentStateId) {
      out.set(v.vehicleId, {
        nextState: null,
        blockedReason: 'El vehículo no tiene un estado actual.',
        note: 'Sin fase actual',
        noteTone: 'rust',
        freight,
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
        freight,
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
      freight,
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
