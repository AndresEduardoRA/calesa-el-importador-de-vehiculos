import type { VehicleState, VehicleStateHistory } from '@/types/database'
import { isBoardPhaseState } from './board-phases'
import {
  isDocumentRequirementCovered,
  type FileCountRule,
} from './document-progress'
import type { LogisticsStep } from './stepper-status'

const MS_PER_DAY = 1000 * 60 * 60 * 24

/**
 * Los números de la cabecera del recorrido y la partición de requisitos que
 * necesita la tarjeta `Ahora`. Todo puro: recibe lo que `getVehicleFlow` ya
 * trajo y no hace I/O.
 */

/**
 * Días desde que el vehículo entró a la cadena — el `recorrido N d` del
 * prototipo.
 *
 * **Se deriva del `history`, no de `logistics_state_spans`.** Esa vista existe
 * y suma exactamente esto, pero su `COMMENT` prohíbe consultarla desde la app
 * porque devuelve el historial entero; §B.4 del rediseño ofrece esta salida en
 * vez de tocar el comentario, y para un solo vehículo el historial ya está en
 * memoria.
 *
 * Se cuenta desde la **primera entrada a una fase de la cadena**, no desde
 * `created_at`: un vehículo que estuvo tres semanas en "Pendiente de resultado"
 * antes de ganar la subasta no lleva tres semanas de recorrido logístico.
 * `null` cuando nunca entró a ninguna.
 */
export function journeyElapsedDays(
  history: Pick<VehicleStateHistory, 'to_state_id' | 'changed_at'>[],
  boardStateIds: Set<string>,
  now: number = Date.now(),
): number | null {
  let earliest: number | null = null
  for (const row of history) {
    if (!boardStateIds.has(row.to_state_id)) {
      continue
    }
    const at = new Date(row.changed_at).getTime()
    if (isNaN(at)) {
      continue
    }
    if (earliest == null || at < earliest) {
      earliest = at
    }
  }
  return earliest == null ? null : Math.floor((now - earliest) / MS_PER_DAY)
}

/**
 * Cuántas fases le quedan por delante — el `quedan M pasos` del prototipo.
 *
 * ⚠ **Es la lectura de la ruta sembrada, no una verdad del grafo.**
 * `vehicle_state_transitions` permite ramas —"En patio" tiene seis salidas— así
 * que "quedan 9" solo es exacto si el vehículo recorre la línea que el seed
 * dibuja. Se muestra igual porque es la pregunta que la gente hace y porque el
 * dato es correcto en la ruta normal; lo que no se hace es fingir que es una
 * proyección del grafo. §B.4 lo tenía marcado como dato sin respaldo pleno.
 *
 * `null` cuando el vehículo no está en ninguna fase de la cadena: ahí no hay
 * "por delante" que contar sin inventar por dónde entraría.
 */
export function remainingSteps(steps: LogisticsStep[]): number | null {
  const currentIndex = steps.findIndex((s) => s.status === 'en_curso')
  if (currentIndex < 0) {
    return null
  }
  return steps.length - currentIndex - 1
}

/**
 * La fase completa inmediatamente anterior a la actual en el orden de la
 * cadena — la columna `Antes` del riel de 3 fases (extraída de
 * `vehicle-logistics-detail.tsx`, donde vivía inline antes del rediseño).
 *
 * Se busca hacia atrás desde la actual y no "la última del historial" porque
 * un vehículo puede haber retrocedido: lo que `Antes` cuenta es de dónde
 * viene en la cadena, no cuál fue el último movimiento.
 *
 * `null` sin fase actual (`currentIndex < 0`) o cuando la actual es la
 * primera del recorrido — no hay ninguna anterior que mostrar.
 */
export function previousCompletedStep(
  steps: LogisticsStep[],
): LogisticsStep | null {
  const currentIndex = steps.findIndex((s) => s.status === 'en_curso')
  if (currentIndex <= 0) {
    return null
  }
  for (let i = currentIndex - 1; i >= 0; i -= 1) {
    if (steps[i]!.status === 'completo') {
      return steps[i]!
    }
  }
  return null
}

/** Cómo está el vehículo respecto de las 12 fases de la cadena. */
export type ChainStanding = 'in_chain' | 'retired_phase' | 'outside'

/**
 * Los tres finales posibles, y por qué importan por separado (§E.1).
 *
 * - `in_chain` — el caso normal: hay un nodo `en_curso`.
 * - `retired_phase` — "En tránsito", "En aduana", "Liberado de aduana": siguen
 *   marcadas `is_logistics_phase` a propósito, y si se reactivan vuelven solas
 *   a la cadena. Son estado actual válido de vehículos históricos.
 * - `outside` — "Reservado", "Entregado", o sin estado: nunca fueron logística.
 *
 * Las dos últimas se ven igual en el recorrido (ningún nodo `en_curso`) pero no
 * significan lo mismo, y el aviso lo dice distinto.
 */
export function chainStanding(
  currentState: VehicleState | null,
): ChainStanding {
  if (currentState == null) {
    return 'outside'
  }
  if (isBoardPhaseState(currentState)) {
    return 'in_chain'
  }
  // "Jubilada" es `is_active = false` con la bandera de logística todavía
  // puesta — esa combinación exacta, no "cualquier cosa marcada como
  // logística que no sea del tablero". Una fase logística FINAL queda fuera
  // por `is_final`, y no está jubilada: está terminada. Meterla acá diría que
  // puede volver a la cadena, que es falso.
  return currentState.is_logistics_phase && !currentState.is_active
    ? 'retired_phase'
    : 'outside'
}

/**
 * Lo mínimo que hace falta para partir los requisitos de una fase.
 *
 * Se declara acá, estructural, en vez de importar `VehicleDocumentRequirement`
 * de `vehiculos`: la dirección entre estas dos features es `vehiculos →
 * logistica`, nunca al revés (README de `logistica`). El tipo de allá encaja
 * sin conversión porque tiene estos tres campos, y los genéricos de abajo
 * devuelven lo que se les pasó, no esta forma recortada.
 */
export interface PhaseRequirement extends FileCountRule {
  documentTypeId: string
  documentTypeName: string
  isBlocking: boolean
}

export interface PhaseRequirementSplit<T extends PhaseRequirement> {
  /** Falta **y frena**: `is_blocking`, sin documento aprobado. */
  blocking: T[]
  /** Falta, pero no frena: esperado (`is_blocking = false`), sin aprobar. */
  expected: T[]
  /** Ya aprobado, bloqueante o no. */
  done: T[]
}

/**
 * Parte los requisitos de una fase en las tres cosas que la tarjeta `Ahora`
 * tiene que decir distinto.
 *
 * **`blocking` vs `expected` es `is_blocking`, no una heurística.** La columna
 * existe desde siempre y F4 la empezó a leer; es exactamente lo que separa
 * "obligatorio" de "esperado". Los cinco requisitos que G3 sembró para las
 * fases que no tenían ninguno entraron todos `is_blocking = false`, así que en
 * esas cinco fases la tarjeta habla solo de `expected` — y decir "falta y
 * frena" ahí sería mentir sobre una transición que no está trabada.
 *
 * **«Cubierto» es por cantidad, igual que la base**: `isDocumentRequirementCovered`
 * (`document-progress`) sobre la cuenta de aprobados vivos del tipo — al menos
 * `minFiles` y, con tope, no más de `maxFiles`. Antes bastaba UN aprobado
 * (`approvedDocumentTypeIds`), y un requisito de «mínimo 2» con uno solo
 * aprobado se leía como cubierto cuando `change_vehicle_state()` lo rechazaba.
 */
export function splitPhaseRequirements<T extends PhaseRequirement>({
  requirements,
  approvedCounts,
}: {
  requirements: T[]
  /** Aprobados y vivos por `document_type_id` (`approvedDocumentCounts`). */
  approvedCounts: Map<string, number>
}): PhaseRequirementSplit<T> {
  const split: PhaseRequirementSplit<T> = {
    blocking: [],
    expected: [],
    done: [],
  }
  for (const req of requirements) {
    if (
      isDocumentRequirementCovered(
        req,
        approvedCounts.get(req.documentTypeId) ?? 0,
      )
    ) {
      split.done.push(req)
    } else if (req.isBlocking) {
      split.blocking.push(req)
    } else {
      split.expected.push(req)
    }
  }
  return split
}
