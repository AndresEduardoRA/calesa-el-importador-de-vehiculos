import type {
  DocumentType,
  VehicleState,
  VehicleStateRequirement,
  VehicleStateTransition,
} from '@/types/database'
import { isBoardPhaseState } from './board-phases'

/** Un requisito de fase ya resuelto contra el catálogo de tipos de documento. */
export interface FlowExplainerRequirement {
  id: string
  documentTypeName: string
  isBlocking: boolean
}

/** Una espera de una fase a una fase de Repuestos (E2). */
export interface FlowExplainerWait {
  id: string
  /** La fase de Repuestos que hay que esperar. */
  waitStateName: string
  isBlocking: boolean
}

export interface FlowExplainerPhase {
  state: VehicleState
  requirements: FlowExplainerRequirement[]
  /** Las esperas a otro flujo que lleva la fase, las que bloquean primero. */
  waits: FlowExplainerWait[]
  /** Los documentos y las esperas que bloquean el avance. */
  blockingCount: number
}

export interface FlowExplainerExample {
  phase: VehicleState
  documentName: string
}

export interface FlowExplainerModel {
  /** Antes de la cadena: subasta y su resultado. */
  before: VehicleState[]
  /** Las fases activas de la cadena logística, en orden. */
  chain: VehicleState[]
  /** Después de la cadena: venta y entrega al cliente. */
  after: VehicleState[]
  /** Jubiladas: ya no son destino de ninguna transición nueva. */
  retired: VehicleState[]
  phaseById: Map<string, FlowExplainerPhase>
  /** Una fase real con un requisito bloqueante, para ilustrar el caso "falta
   *  un documento" con nombres reales en vez de inventados. `null` si hoy
   *  ninguna fase tiene uno. */
  blockingExample: FlowExplainerExample | null
}

/**
 * Todos los estados alcanzables desde `startIds` siguiendo
 * `vehicle_state_transitions`, sin cruzar ningún estado de `stopIds`. Un
 * estado de `stopIds` puede ser DESTINO de un paso (queda fuera del
 * resultado, ahí se corta), pero nunca ORIGEN de uno nuevo.
 */
function reachableWithoutCrossing(
  startIds: Set<string>,
  transitions: VehicleStateTransition[],
  stopIds: Set<string>,
): Set<string> {
  const visited = new Set(startIds)
  const queue = [...startIds]
  while (queue.length > 0) {
    const current = queue.pop()
    if (current == null || stopIds.has(current)) {
      continue
    }
    for (const t of transitions) {
      if (t.from_state_id === current && !visited.has(t.to_state_id)) {
        visited.add(t.to_state_id)
        queue.push(t.to_state_id)
      }
    }
  }
  return visited
}

/**
 * Agrupa el catálogo de `vehicle_states` en los mismos 4 tramos que
 * `docs/logistica-flujo.md` §2 — derivados de las banderas del catálogo
 * (`is_logistics_phase`, `is_active`, `is_initial`) y del grafo real de
 * `vehicle_state_transitions`, nunca de un nombre, un id o un `sort_order`
 * fijo, para que el resultado siga siendo correcto después de que un admin
 * renombre, reordene o reconfigure una fase.
 *
 * **Por qué el grafo y no solo `sort_order`.** Un estado final que cuelga de
 * ANTES de la cadena puede tener un `sort_order` mayor que el primer paso de
 * la cadena (ej. "Subasta perdida" en 35, entre "Subasta ganada" en 30 y
 * "Grúa a patio USA" en 32) — comparar números lo clasificaría mal, del lado
 * de después. El camino real desde el/los estado/s `is_initial` sin cruzar
 * la cadena es la única fuente que no se confunde con esto.
 *
 * Puro, sin I/O — recibe lo que `fetchFlowExplainerData` ya trajo.
 */
export function buildFlowExplainerModel({
  states,
  transitions,
  requirements,
  documentTypes,
  waits = [],
}: {
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  requirements: VehicleStateRequirement[]
  documentTypes: DocumentType[]
  /** Las esperas a otro flujo (E2), `{ stateId }` más lo que se muestra. Opcional. */
  waits?: (FlowExplainerWait & { stateId: string })[]
}): FlowExplainerModel {
  const docNameById = new Map(documentTypes.map((d) => [d.id, d.name]))

  const chain = states
    .filter(isBoardPhaseState)
    .sort((a, b) => a.sort_order - b.sort_order)
  const retired = states
    .filter((s) => s.is_logistics_phase && !s.is_active)
    .sort((a, b) => a.sort_order - b.sort_order)

  const others = states.filter(
    (s) =>
      s.is_active &&
      !isBoardPhaseState(s) &&
      !(s.is_logistics_phase && !s.is_active),
  )

  const chainIds = new Set(chain.map((s) => s.id))
  const initialIds = new Set(
    others.filter((s) => s.is_initial).map((s) => s.id),
  )
  const beforeIds = reachableWithoutCrossing(initialIds, transitions, chainIds)

  const before = others
    .filter((s) => beforeIds.has(s.id))
    .sort((a, b) => a.sort_order - b.sort_order)
  const after = others
    .filter((s) => !beforeIds.has(s.id))
    .sort((a, b) => a.sort_order - b.sort_order)

  const phaseById = new Map<string, FlowExplainerPhase>()
  let blockingExample: FlowExplainerExample | null = null

  for (const state of states) {
    const reqs = requirements
      // document_type_id != null deja afuera los requisitos `kind = 'field'`
      // (A5a, docs/repuestos-y-flujos.md §2.6): el explicador de hoy solo
      // sabe mostrar documentos, la UI para datos es A6.
      .filter(
        (r): r is typeof r & { document_type_id: string } =>
          r.state_id === state.id && r.document_type_id != null,
      )
      .map((r) => ({
        id: r.id,
        documentTypeName: docNameById.get(r.document_type_id) ?? '—',
        isBlocking: r.is_blocking,
      }))
      .sort(
        (a, b) =>
          Number(b.isBlocking) - Number(a.isBlocking) ||
          a.documentTypeName.localeCompare(b.documentTypeName, 'es'),
      )
    const stateWaits = waits
      .filter((w) => w.stateId === state.id)
      .map(({ id, waitStateName, isBlocking }) => ({
        id,
        waitStateName,
        isBlocking,
      }))
      .sort(
        (a, b) =>
          Number(b.isBlocking) - Number(a.isBlocking) ||
          a.waitStateName.localeCompare(b.waitStateName, 'es'),
      )
    // El ejemplo de «falta un documento» y el conteo de documentos siguen siendo de
    // documentos; las esperas se suman sólo al total de lo que bloquea la fase.
    const blockingCount = reqs.filter((r) => r.isBlocking).length
    phaseById.set(state.id, {
      state,
      requirements: reqs,
      waits: stateWaits,
      blockingCount:
        blockingCount + stateWaits.filter((w) => w.isBlocking).length,
    })

    if (!blockingExample && blockingCount > 0) {
      const doc = reqs.find((r) => r.isBlocking)
      if (doc) {
        blockingExample = { phase: state, documentName: doc.documentTypeName }
      }
    }
  }

  return { before, chain, after, retired, phaseById, blockingExample }
}
