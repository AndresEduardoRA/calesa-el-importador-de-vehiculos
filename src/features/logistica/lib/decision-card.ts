import { containerAdvanceNotice } from '@/lib/container-window'
import type { VehicleState } from '@/types/database'
import {
  splitPhaseRequirements,
  type PhaseRequirement,
} from './vehicle-journey'

export interface DecisionRequirementRow<T extends PhaseRequirement> {
  requirement: T
  /** `true` = todavía falta y frena la salida (`FRENA`); `false` = ya
   *  aprobado (`SUBIDO`). */
  blocking: boolean
}

export interface DecisionCardData<T extends PhaseRequirement> {
  /** Destino del camino feliz. `null` = fin del camino sembrado, o sin
   *  transición hacia adelante configurada — la tarjeta lo dice en vez de
   *  mostrar una lista vacía que se lea como "nada frena". */
  target: VehicleState | null
  title: string
  subtitle: string
  /** Solo requisitos BLOQUEANTES del destino, uno por fila, ordenados por
   *  nombre — mismo orden que arma el SQL de `change_vehicle_state()`
   *  (`order by dt.name`). Los no bloqueantes ("esperado") no entran acá:
   *  no frenan nada y mezclarlos volvería a leerse como la confusión que
   *  este rediseño corrige. */
  rows: DecisionRequirementRow<T>[]
  /** Lo que frena y NO es un documento: los datos del vehículo que faltan (con su etiqueta)
   *  y las esperas a repuestos sin cumplir (con su motivo, sólo números). No se resuelven
   *  subiendo un archivo, así que no son una fila de documento. Vacío = nada de esto frena. */
  otherMissing: string[]
}

/**
 * `[a]`, `[a, b]` → `"a y b"`; `[a, b, c]` → `"a, b y c"`.
 *
 * Exportada porque es la misma redacción que usan los puntos de render que
 * nombran la fase destino fuera de esta tarjeta (`StateChanger`, La cadena,
 * el cambio de estado en lote): una sola forma de decir «falta A y B», no
 * una por pantalla.
 */
export function joinWithY(items: string[]): string {
  if (items.length <= 1) {
    return items[0] ?? ''
  }
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/**
 * La tarjeta de decisión de `1a`: nombra el destino del camino feliz y sus
 * requisitos bloqueantes, cada uno ya resuelto en `FRENA` o `SUBIDO`.
 *
 * **No es una regla nueva.** `rows` sale de partir los requisitos del
 * destino con `splitPhaseRequirements` —la misma función que ya separaba
 * `blocking`/`done` para la fase actual en la pantalla vieja— filtrados
 * antes a solo bloqueantes: lo que queda en `blocking` es exactamente el
 * conjunto que arma `missingRequirementsByState[destino]` en
 * `vehicle-logistics.ts` (`is_blocking` sin cubrir), y lo que queda en `done`
 * son esos mismos bloqueantes ya cubiertos. «Cubierto» es por cantidad
 * (`isDocumentRequirementCovered`), no por haber un aprobado.
 *
 * `requirementsByDestination` y `target` los resuelve quien llama (mismo
 * `nextState` que arma el riel, para no calcularlo dos veces).
 */
export function buildDecisionCard<T extends PhaseRequirement>({
  target,
  requirementsByDestination,
  approvedCounts,
  otherMissing = [],
}: {
  target: VehicleState | null
  /** Requisitos (bloqueantes y no) del estado destino, tal como vienen de
   *  `requirementsByState[destino]`. */
  requirementsByDestination: T[]
  /** Aprobados y vivos de este vehículo por `document_type_id`
   *  (`approvedDocumentCounts`): un requisito se cubre por cantidad, no por
   *  presencia. */
  approvedCounts: Map<string, number>
  /**
   * Lo que falta para entrar al destino y no es un documento: datos y esperas, ya redactados
   * (`missingNonDocumentByState[destino]` de `getVehicleLogisticsData`). Hasta A5b esta tarjeta
   * sólo miraba documentos y decía «Nada frena el paso a X» con un dato faltante; la base lo
   * rechazaba recién al confirmar. Opcional: sin esto la tarjeta es la de siempre.
   */
  otherMissing?: readonly string[]
}): DecisionCardData<T> {
  if (!target) {
    return {
      target: null,
      title: 'No hay una fase siguiente configurada en la cadena',
      subtitle:
        'El camino sembrado termina acá, o falta una transición hacia adelante configurada. «Cambiar estado» sigue disponible para un destino que no sea el siguiente.',
      rows: [],
      otherMissing: [],
    }
  }

  const blockingReqs = requirementsByDestination.filter((r) => r.isBlocking)
  const split = splitPhaseRequirements({
    requirements: blockingReqs,
    approvedCounts,
  })

  const rows: DecisionRequirementRow<T>[] = [
    ...split.blocking.map((r) => ({ requirement: r, blocking: true })),
    ...split.done.map((r) => ({ requirement: r, blocking: false })),
  ].sort((a, b) =>
    a.requirement.documentTypeName.localeCompare(
      b.requirement.documentTypeName,
      'es',
    ),
  )

  const missingDocs = rows
    .filter((r) => r.blocking)
    .map((r) => r.requirement.documentTypeName)
  const others = [...otherMissing]
  // Documentos primero, después datos y esperas: el orden del mensaje de la base.
  const missingNames = [...missingDocs, ...others]
  const title =
    missingNames.length === 0
      ? `Nada frena el paso a ${target.name}`
      : `Falta ${joinWithY(missingNames)} para entrar a ${target.name}`
  const subtitle =
    missingNames.length === 0
      ? `Los requisitos bloqueantes de ${target.name} ya están aprobados.`
      : others.length === 0
        ? `Son los documentos que pide ${target.name} — la fase destino, no la actual. Sin ellos, el servidor rechaza el movimiento.`
        : missingDocs.length === 0
          ? `Es lo que pide ${target.name} — la fase destino, no la actual — y no se resuelve subiendo un documento: un dato se carga en la ficha y una espera se cumple cuando el otro flujo avanza. Sin eso, el servidor rechaza el movimiento.`
          : `Son los documentos, datos y esperas que pide ${target.name} — la fase destino, no la actual. Sin ellos, el servidor rechaza el movimiento.`

  return { target, title, subtitle, rows, otherMissing: others }
}

/**
 * H9: el aviso de la tarjeta «Para continuar» cuando el destino pide el contenedor o la referencia de
 * embarque (un requisito de dato bloqueante que todavía falta: `missingContainerStateIds`) y la fase
 * ACTUAL no deja asignarlos. La marca se lee de la fase actual del vehículo, no de la ventana de la
 * tarjeta de transporte (que es `null` sin permiso de editarlo): la causa vale para cualquiera que
 * mire. `null` sin destino o sin fase actual.
 */
export function decisionContainerNotice({
  currentState,
  target,
  missingContainerStateIds,
}: {
  currentState: Pick<
    VehicleState,
    'name' | 'allows_container_assignment'
  > | null
  target: Pick<VehicleState, 'id' | 'name'> | null
  missingContainerStateIds: readonly string[]
}): string | null {
  if (!currentState || !target) {
    return null
  }
  return containerAdvanceNotice({
    flow: 'usa',
    window: {
      phaseName: currentState.name,
      allowed: currentState.allows_container_assignment,
    },
    targetName: target.name,
    targetNeedsContainer: missingContainerStateIds.includes(target.id),
  })
}
