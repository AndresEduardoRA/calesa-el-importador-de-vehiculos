import type {
  DocumentType,
  PartStateRequirement,
  VehicleState,
  VehicleStateRequirement,
  VehicleStateRequirementKind,
  UserRole,
  VehicleStateTransition,
} from '@/types/database'
import {
  CHINA_FLOW_FIELDS,
  FLOW_FIELDS,
  PART_FLOW_FIELDS,
  flowFieldLabel,
  type FlowField,
} from './flow-fields'
import { resolveFlowRules, type FlowRules } from './flow-rules'
import {
  documentTypeExpiry,
  type DocumentTypeExpiry,
} from '@/features/logistica/lib/document-expiry'
import { buildCustomsAccessChecks } from './customs-access-check'
import type { FlowRoleGrants } from './flow-role-rules'
import type { OutOfRuleByPhase } from '@/lib/phase-out-of-rule'

/**
 * Los tres flujos que gobierna `/configuracion/flujos` (docs/flujos-por-origen.md
 * §1.3): **USA** (el de vehículos de siempre), **China** (C1) y **Repuestos** (B2). Un motor, una pantalla,
 * un catálogo de fases por flujo. Se llamaba `'vehicles'` y no decía cuál de los
 * dos flujos de vehículos era: es el argumento de RyF §1.2 contra un nombre que
 * mentiría para siempre. Son también las claves de `flow_settings.flow_key`.
 */
export type FlowKind = 'usa' | 'china' | 'parts'

/** El valor de `?flujo=` para cada flujo. */
export const FLOW_QUERY_VALUE: Record<FlowKind, string> = {
  usa: 'usa',
  china: 'china',
  parts: 'repuestos',
}

/**
 * `?flujo=` → flujo; cualquier otra cosa (o nada) es `null`, nunca un error.
 * **`vehiculos` sigue funcionando** como `usa`: enlaces y marcadores viejos.
 */
export function flowFromQuery(
  raw: string | string[] | undefined,
): FlowKind | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  switch (value) {
    case 'usa':
    case 'vehiculos':
      return 'usa'
    case 'china':
      return 'china'
    case 'repuestos':
      return 'parts'
    default:
      return null
  }
}

/**
 * El enlace a una fase de un flujo en `/configuracion/flujos`: la pestaña del flujo con la
 * fase ya seleccionada (`?fase=`, E3). Es lo que usan «Esperan a este flujo…» y «la
 * esperan N fases» para llevar a la pestaña donde se edita cada espera.
 */
export function flowPhaseHref(kind: FlowKind, stateId: string): string {
  return `/configuracion/flujos?flujo=${FLOW_QUERY_VALUE[kind]}&fase=${encodeURIComponent(stateId)}`
}

/**
 * El **cableado** de cada flujo (§4.4): lo que el código sabe hacer y no cambia
 * desde la pantalla. **Es la única fuente**: ni el inspector ni la pantalla
 * comparan `kind === 'parts'` para decidir si muestran algo; preguntan acá. Lo
 * que el dueño enciende y apaga —las cuatro reglas— es dato (`flow_settings`) y
 * viaja aparte, en `FlowRules` (`lib/flow-rules.ts`).
 */
export interface FlowStructure {
  /**
   * «Cuenta como llegada para repuestos» (§8, B5; §3.5): existe en los flujos de
   * **vehículos** —USA y, desde C6, China— y se elige en el bloque «Conexiones». Repuestos
   * no la tiene: es el flujo que la mira.
   */
  arrivalMarker: boolean
  /**
   * Quién puede mover hasta una fase. `'vehicle'`: el enum con su exención de
   * dueño/admin, roles adicionales y lista por transición (A7). `'phase'`:
   * sólo roles, sólo por fase, sin exención (§4.3; también China, §6.3).
   */
  roleRule: 'vehicle' | 'phase'
  /** Los datos evaluables que ofrece «Qué pide para entrar». Vacío = sólo documentos. */
  requirementFields: readonly FlowField[]
  /**
   * Dónde se administra el catálogo de tipos de documento. `'modal'`: el de
   * USA, acá mismo. `'page'`: el de repuestos vive en `/repuestos/catalogos` y el
   * de China en `/china/tipos-de-documento` (otra clave cada uno), y renombrar un tipo
   * desde un requisito no se ofrece. `'none'`: un flujo sin documentos (ninguno hoy desde
   * C5): «Qué pide para entrar» no ofrece «Documento» y dice por qué.
   */
  documentCatalog: 'modal' | 'page' | 'none'
  /** Cómo se llama la página del catálogo (`'page'`), para el enlace de «dónde se cargan». */
  documentCatalogLabel: string
  /** El sustantivo de lo que recorre el flujo, con su género (`unidad` es femenino). */
  noun: { one: string; many: string; feminine: boolean }
  /**
   * La marca de fase «Se puede asignar contenedor» (H9, `allows_container_assignment`): existe en
   * los tres flujos y gobierna lo que acá se dice. `fieldKeys` son los datos de «Qué pide para
   * entrar» que esa marca hace inalcanzables si ninguna fase del camino la tiene encendida (los
   * lee «Revisar»; en USA y China incluye la referencia de embarque porque la misma marca la
   * gobierna).
   * `label` es el texto de la casilla del inspector y `covers` lo que se puede poner, cambiar o
   * vaciar en una fase con la marca encendida, ya con el dueño del dato.
   */
  containerAssignment: {
    fieldKeys: readonly string[]
    label: string
    covers: string
  }
  /**
   * La ventana de la declaración de aduana (H8, `vehicle_states.allows_customs_declaration`):
   * en qué fases se puede meter o sacar un vehículo de una declaración. Sólo USA: China
   * nacionaliza con fase + documento y Repuestos no nacionaliza.
   */
  customsDeclaration: boolean
}

export const FLOW_STRUCTURE: Record<FlowKind, FlowStructure> = {
  usa: {
    arrivalMarker: true,
    roleRule: 'vehicle',
    requirementFields: FLOW_FIELDS,
    documentCatalog: 'modal',
    documentCatalogLabel: 'Catálogo de documentos',
    noun: { one: 'vehículo', many: 'vehículos', feminine: false },
    containerAssignment: {
      fieldKeys: ['transport.container_number', 'transport.booking_reference'],
      label:
        'Se puede asignar contenedor y la referencia de embarque (booking / BL)',
      covers:
        'el contenedor y la referencia de embarque (booking / BL) del vehículo',
    },
    customsDeclaration: true,
  },
  // China (C1): sus fases se arman desde la pantalla como las de repuestos. Sus datos
  // evaluables llegaron con C2, sus documentos —con catálogo propio, decisión #6— con C5, y su
  // fase de llegada (`china_unit_states.counts_as_parts_arrival`) con C6.
  china: {
    arrivalMarker: true,
    roleRule: 'phase',
    requirementFields: CHINA_FLOW_FIELDS,
    documentCatalog: 'page',
    documentCatalogLabel: 'Tipos de documento de China',
    noun: { one: 'unidad', many: 'unidades', feminine: true },
    // La referencia (booking / BL) la gobierna la misma marca desde el paso de Embarques
    // (decisión del dueño posterior a H9), como en USA.
    containerAssignment: {
      fieldKeys: ['unit.container_number', 'unit.booking_reference'],
      label:
        'Se puede asignar contenedor y la referencia de embarque (booking / BL)',
      covers:
        'el contenedor y la referencia de embarque (booking / BL) de la unidad',
    },
    customsDeclaration: false,
  },
  parts: {
    arrivalMarker: false,
    roleRule: 'phase',
    requirementFields: PART_FLOW_FIELDS,
    documentCatalog: 'page',
    documentCatalogLabel: 'Catálogos de repuestos',
    noun: { one: 'repuesto', many: 'repuestos', feminine: false },
    containerAssignment: {
      fieldKeys: ['item.container_number'],
      label: 'Se puede asignar contenedor',
      covers:
        'el contenedor del repuesto, incluido pasar o quitar «Viaja con el vehículo»',
    },
    customsDeclaration: false,
  },
}

/**
 * Los determinantes y el adjetivo que concuerdan con el sustantivo del flujo: «un vehículo»,
 * «un repuesto», pero «una unidad». Para los textos de la pantalla que nombran lo que recorre
 * el flujo con un artículo delante (los de los flujos masculinos salen idénticos a como eran).
 */
export function nounForms(kind: FlowKind) {
  return FLOW_STRUCTURE[kind].noun.feminine
    ? {
        un: 'una',
        Un: 'Una',
        el: 'la',
        del: 'de la',
        llegado: 'llegada',
        El: 'La',
        ningun: 'ninguna',
        Ningun: 'Ninguna',
        todo: 'toda',
        nuevo: 'nueva',
        los: 'las',
        Los: 'Las',
        viejos: 'viejas',
      }
    : {
        un: 'un',
        Un: 'Un',
        el: 'el',
        del: 'del',
        llegado: 'llegado',
        El: 'El',
        ningun: 'ningún',
        Ningun: 'Ningún',
        todo: 'todo',
        nuevo: 'nuevo',
        los: 'los',
        Los: 'Los',
        viejos: 'viejos',
      }
}

/** «1 vehículo» / «3 repuestos». */
export function countNoun(kind: FlowKind, n: number): string {
  const { one, many } = FLOW_STRUCTURE[kind].noun
  return `${n} ${n === 1 ? one : many}`
}

/** Cuántos nodos por fila dibuja «El camino». Sale del prototipo. */
export const CHAIN_ROW_SIZE = 5

/**
 * Un requisito ya resuelto contra el catálogo de tipos de documento (`kind =
 * 'document'`) o el catálogo de campos (`kind = 'field'`, A6). Los campos del
 * otro tipo quedan en `null` — nunca los dos a la vez, el CHECK de la base lo
 * garantiza.
 */
export interface FlowRequirement {
  id: string
  kind: VehicleStateRequirementKind
  /**
   * Una espera (`kind = 'wait'`, E3 de docs/flujos-por-origen.md §3.2): la fase del
   * OTRO flujo a la que ésta espera. `null` en los de documento y de dato. Una espera
   * no trae `documentTypeId`, `fieldKey`, cantidad ni formato.
   */
  wait: FlowWaitTarget | null
  documentTypeId: string | null
  documentTypeName: string | null
  fieldKey: string | null
  fieldLabel: string | null
  isBlocking: boolean
  notes: string | null
  minFiles: number
  maxFiles: number | null
  allowedMimeTypes: string[] | null
  /**
   * El umbral de un requisito de dato (`threshold_pct`, 20261008130000), sólo si lo tiene: hoy sólo
   * «Chapería pagada (umbral)» lo toma (20261008140000). La tarjeta lo muestra («· al menos 50 %»),
   * se cambia con «Cambiar %» y viaja al «cuántos quedarían».
   */
  thresholdPct?: number
  /**
   * Paso 5 de chapería: el tipo de documento VENCE (`document_types.expiry_mode`). Un vencido cuenta
   * como si faltara (D6): la tarjeta lo dice. Sólo en los de documento de USA.
   */
  documentTypeExpires?: true
}

/** La fase del otro flujo a la que espera un requisito `wait`. */
export interface FlowWaitTarget {
  /** El flujo de la fase esperada: el OTRO. */
  flow: FlowKind
  stateId: string
  stateName: string
  /** Jubilada: nadie nuevo llega a ella; sólo cumplen los que ya pasaron. */
  retired: boolean
}

/** «Repuestos» / «USA» / «China»: cómo se nombra un flujo en una frase. */
export const FLOW_LABEL: Record<FlowKind, string> = {
  usa: 'USA',
  china: 'China',
  parts: 'Repuestos',
}

/** «Espera a «Instalado» de Repuestos»: la misma frase que la bitácora (E1). */
export function waitName(w: FlowWaitTarget): string {
  return `Espera a «${w.stateName}» de ${FLOW_LABEL[w.flow]}`
}

/** El nombre a mostrar, sin importar el `kind`. */
export function requirementName(r: FlowRequirement): string {
  return r.wait ? waitName(r.wait) : (r.documentTypeName ?? r.fieldLabel ?? '—')
}

export interface FlowStateVM {
  state: VehicleState
  vehicles: number
  /**
   * Vehículos que la tienen en su historial (`vehicle_state_history`, de
   * cualquiera de los dos lados: `from_state_id` o `to_state_id`) — una de
   * las razones por las que no se puede borrar.
   */
  inHistory: number
  /**
   * Vehículos que la usan como `auction_auto_state_id` (autoclasificación de
   * subasta). Esa FK es `RESTRICT`: borrar la fase con esto en más de cero
   * falla en la base, así que se cuenta para poder explicarlo antes.
   */
  autoAssignCount: number
  requirements: FlowRequirement[]
  blockingCount: number
  /**
   * Las esperas de fases del OTRO flujo que nombran ésta (E3): son las que impiden
   * borrarla (la FK `wait_*` es `RESTRICT`, §3.2). Sólo esperas de fase —«Llegó el
   * vehículo» no es una FK—.
   */
  awaitedBy: FlowWaitLink[]
  /**
   * `allowedRoles` es la lista propia de la transición (`null` = usa la regla
   * de la fase destino) — A7 de docs/repuestos-y-flujos.md §4.2.
   */
  incoming: {
    transitionId: string
    state: VehicleState
    allowedRoles: UserRole[] | null
  }[]
  outgoing: { transitionId: string; state: VehicleState }[]
  /** Promedio real de estadía, de `logistics_state_durations`. */
  avgDays: number | null
  /** Umbral vigente y si lo hereda del default de configuración. */
  staleDays: number
  staleInherited: boolean
  /** `sort_order` empatado con otra fase: la cadena no tiene orden estable. */
  duplicateOrder: boolean
}

/** Una fase del OTRO flujo, lo que hace falta para nombrar y ordenar una espera. */
export interface FlowStateRef {
  id: string
  name: string
  isActive: boolean
  isFinal: boolean
  sortOrder: number
  /** `counts_as_parts_arrival`: la fase de llegada de un flujo de vehículos. */
  countsAsArrival: boolean
  /**
   * A qué flujo pertenece la fase. Sin él es `connections.otherKind`: hasta C6 cada flujo
   * miraba a **uno** solo (USA↔Repuestos, China→Repuestos), y los que siguen así no lo
   * declaran. Repuestos mira a **dos** (USA y China) y marca cada fase con el suyo.
   */
  flow?: FlowKind
}

/** El flujo de una fase del otro extremo: el suyo, o el `otherKind` de las conexiones. */
export function stateRefFlow(ref: FlowStateRef, otherKind: FlowKind): FlowKind {
  return ref.flow ?? otherKind
}

/**
 * Una espera de la OTRA tabla de requisitos hacia una fase de ESTE flujo (o hacia su
 * fase de llegada). Es lo que la pestaña de este flujo no tiene y necesita para decir
 * «la esperan N fases».
 */
export interface IncomingWaitRow {
  id: string
  /** La fase del otro flujo que espera. */
  stateId: string
  isBlocking: boolean
  /** `null`: es «Llegó el vehículo» (`project.vehicle_arrived`), la fase de llegada de este flujo. */
  waitStateId: string | null
  /**
   * El flujo de la fase que espera. Sin él es `connections.otherKind`. Repuestos recibe las
   * esperas de dos flujos (las de USA y las de China) y las marca.
   */
  flow?: FlowKind
}

/** Lo que `buildFlowModel` necesita saber del otro flujo para armar las conexiones. */
export interface FlowConnectionsInput {
  /**
   * El flujo de la otra punta, y el que se da por bueno cuando una fase o una espera no
   * declara el suyo (`flow`). USA mira a Repuestos, China mira a Repuestos y Repuestos mira
   * a USA **y a China** (C6): para éste `otherKind` es `'usa'` y las fases de China traen
   * `flow: 'china'`.
   */
  otherKind: FlowKind
  otherStates: FlowStateRef[]
  incomingWaits: IncomingWaitRow[]
}

/** Una espera entre dos flujos, con los dos extremos ya nombrados y ordenados. */
export interface FlowWaitLink {
  requirementId: string
  /** La fase que espera, y su flujo. */
  stateFlow: FlowKind
  stateId: string
  stateName: string
  stateSortOrder: number
  /** La fase esperada, y su flujo. `null` = «Llegó el vehículo» sin fase de llegada marcada. */
  waitFlow: FlowKind
  waitStateId: string | null
  waitStateName: string
  waitSortOrder: number | null
  waitRetired: boolean
  isBlocking: boolean
  /** Es `project.vehicle_arrived`: la espera a la fase de llegada del flujo del vehículo (§3.5). */
  viaArrival: boolean
}

/** El bloque «Conexiones» (§3.7): las esperas en los dos sentidos y la fase de llegada. */
export interface FlowConnections {
  otherKind: FlowKind
  /**
   * Los flujos de la otra punta, en el orden de las pestañas (USA, China, Repuestos): uno solo
   * salvo en Repuestos, que mira a USA y a China. Lo usan los textos que nombran «el otro flujo».
   */
  otherKinds: FlowKind[]
  /** «Este flujo espera a…» (las de fase y «Llegó el vehículo»). */
  waits: FlowWaitLink[]
  /** «Esperan a este flujo…»: se ven acá y se editan en la pestaña del otro flujo. */
  awaitedBy: FlowWaitLink[]
  /** La fase marcada como llegada de este flujo (sólo flujos de vehículos), si hay una. */
  arrivalState: FlowStateVM | null
}

export type CheckTone = 'rust' | 'copper' | 'pine'

export interface FlowCheck {
  key: string
  label: string
  tone: CheckTone
  /** La fase a la que apunta el aviso (una línea por fase): la franja la abre en el inspector. */
  stateId?: string
}

export interface FlowModel {
  kind: FlowKind
  /** Fases por las que pasa el vehículo: activas y no finales, en orden. */
  chain: FlowStateVM[]
  /** Estados finales activos: el vehículo se va de la cadena y no vuelve. */
  exits: FlowStateVM[]
  /** Jubilados (`is_active = false`). Siguen siendo estado real de vehículos. */
  retired: FlowStateVM[]
  byId: Map<string, FlowStateVM>
  checks: FlowCheck[]
  /** Las esperas en los dos sentidos (E3). Sin `connections` en la entrada, vacío. */
  connections: FlowConnections
  /** Filas de `CHAIN_ROW_SIZE` nodos, como las dibuja el prototipo. */
  chainRows: FlowStateVM[][]
  totalVehiclesInChain: number
}

export interface BuildFlowModelInput {
  /** Por defecto, USA: es lo que los tests y la pestaña de siempre usan. */
  kind?: FlowKind
  /**
   * Las reglas vigentes del flujo (`flow_settings`, ya resueltas). Por defecto,
   * las de hoy (`resolveFlowRules(kind)`): sin fila en `flow_settings` la pantalla
   * es la de siempre.
   */
  rules?: FlowRules
  /**
   * Las fases del flujo, con la forma de `vehicle_states`. Las de repuestos
   * llegan adaptadas (`lib/part-flow-data.ts`): las columnas que sólo tienen
   * sentido para vehículos van con su valor neutro y ninguna sección que las
   * use se muestra (`FLOW_SUPPORT`).
   */
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  requirements: FlowRequirementRow[]
  documentTypes: DocumentType[]
  vehicleCounts: Record<string, number>
  historyCounts: Record<string, number>
  autoAssignCounts: Record<string, number>
  durations: { stateId: string; avgDays: number | null }[]
  staleDefaultDays: number
  /**
   * El otro flujo (E3, §3.7): sus fases, para nombrar lo que una espera espera, y las
   * esperas suyas que nombran las de éste. Sin esto no hay conexiones: las esperas se
   * muestran con el nombre de la fase que se pueda resolver y nada más.
   */
  connections?: FlowConnectionsInput
  /**
   * Los roles del flujo con sus permisos de logística (H8, `FlowRoleGrants.logisticsAccess`): sin
   * esto «Revisar» no avisa de quien quedaría frenado por las claves de aduana. Sólo USA.
   */
  roleGrants?: FlowRoleGrants
  /**
   * La regla «Para el cliente, el vehículo llegó al entrar a: [fase]» (H19) y cuántos vehículos tienen
   * referencia de embarque: sin esto «Revisar» no avisa de la regla vacía. Sólo USA.
   */
  clientArrival?: ClientArrivalInput
  /**
   * Quiénes están fuera de regla en cada fase (H3), tal como los trae el lector de la base —sólo lo
   * que quien mira ve—: sin esto «Revisar» no lista las fases con entidades fuera de regla.
   */
  outOfRule?: OutOfRuleByPhase
}

/** La regla de llegada para el cliente, para «Revisar» (H19). */
export interface ClientArrivalInput {
  /** La fase elegida; `null` = la regla está vacía. */
  stateId: string | null
  /** Vehículos con referencia de embarque: los que el portal muestra con bloque «Embarque». */
  vehiclesWithReference: number
}

/**
 * **Las fases con entidades fuera de regla** (H3, «Revisar» no tenía este chequeo): una línea por
 * fase, con la cantidad y —en la franja— el enlace al inspector de esa fase, donde está la lista con
 * un enlace a cada ficha. Es la MISMA lista que el inspector (`outOfRule` del lector de la base, sólo
 * lo que quien mira ve): la cantidad es la del título de ese bloque y no puede contradecirlo. Se
 * recorren todas las fases (activas, finales y jubiladas: una entidad puede estar parada en cualquiera)
 * en el orden de la pantalla. Sin nadie fuera de regla no hay línea —no hay un «todo bien» verde: quien
 * mira puede no ver a todos, y un verde diría «todos cumplen»—.
 */
export function buildOutOfRuleChecks(
  states: readonly FlowStateVM[],
  outOfRule: OutOfRuleByPhase | undefined,
  kind: FlowKind,
): FlowCheck[] {
  if (!outOfRule) {
    return []
  }
  return states.flatMap((v) => {
    const total = outOfRule[v.state.id]?.total ?? 0
    return total > 0
      ? [
          {
            key: `fuera-de-regla:${v.state.id}`,
            tone: 'rust' as const,
            label: `«${v.state.name}»: ${countNoun(kind, total)} fuera de regla`,
            stateId: v.state.id,
          },
        ]
      : []
  })
}

/**
 * **La regla de llegada para el cliente, vacía** (H19). Sin fase elegida el portal nunca dice
 * «Llegó a destino el…»: un vehículo en un embarque muestra su salida y su llegada estimada aunque
 * ya haya llegado. Se avisa sólo si hay a quién afectar (vehículos con referencia de embarque). La
 * regla también queda vacía sola cuando su fase se borra o se jubila.
 */
export function buildClientArrivalChecks(
  input: ClientArrivalInput | undefined,
): FlowCheck[] {
  if (!input || input.stateId != null || input.vehiclesWithReference === 0) {
    return []
  }
  const n = input.vehiclesWithReference
  return [
    {
      key: 'llegada-cliente',
      tone: 'rust',
      label: `Falta la fase de llegada para el cliente: ${countNoun('usa', n)} en un embarque no ${n === 1 ? 'dirá' : 'dirán'} «Llegó a destino»`,
    },
  ]
}

/**
 * Un requisito con las columnas de espera: `wait_part_state_id` (las de USA y de China hacia
 * Repuestos) y, sólo en la fila de repuestos, `wait_vehicle_state_id` (hacia USA) y
 * `wait_china_state_id` (hacia China, C6): exactamente una de las tres en una espera.
 * `threshold_pct` (el umbral de un dato, 20261008130000) es sólo de USA: las filas de China y de
 * Repuestos no lo traen.
 */
export type FlowRequirementRow = Omit<
  VehicleStateRequirement,
  'threshold_pct'
> &
  Partial<Pick<VehicleStateRequirement, 'threshold_pct'>> &
  Partial<
    Pick<PartStateRequirement, 'wait_vehicle_state_id' | 'wait_china_state_id'>
  >

/** Las claves de dato que son una espera a la fase de llegada del vehículo (B5). */
const ARRIVAL_FIELD_KEY = 'project.vehicle_arrived'

/**
 * El flujo y la fase a los que apunta una fila `wait`, según la columna que trae
 * (`wait_part_state_id` → Repuestos, `wait_vehicle_state_id` → USA, `wait_china_state_id` →
 * China, C6). La base garantiza que hay exactamente una.
 */
function waitTargetOf(
  r: FlowRequirementRow,
): { flow: FlowKind; stateId: string } | null {
  if (r.wait_part_state_id != null) {
    return { flow: 'parts', stateId: r.wait_part_state_id }
  }
  if (r.wait_vehicle_state_id != null) {
    return { flow: 'usa', stateId: r.wait_vehicle_state_id }
  }
  if (r.wait_china_state_id != null) {
    return { flow: 'china', stateId: r.wait_china_state_id }
  }
  return null
}

/**
 * Arma todo lo que la pantalla dibuja, a partir de las filas crudas. **Puro**:
 * sin I/O, sin React, testeable.
 *
 * El reparto en tres grupos sale de las banderas, no de una lista fija: la
 * cadena es `is_active ∧ ¬is_final`; las salidas son `is_active ∧ is_final`; y
 * los jubilados son `¬is_active`, que se muestran a propósito —siguen siendo
 * estado actual de vehículos históricos y la pantalla es el único lugar donde
 * se los puede ver (§E.1)—. El prototipo dibuja 13 fases y omite la cola
 * comercial; gana el código, que opera sobre los 24 estados reales.
 */
export function buildFlowModel(input: BuildFlowModelInput): FlowModel {
  const {
    kind = 'usa',
    rules = resolveFlowRules(kind),
    states,
    transitions,
    requirements,
    documentTypes,
    vehicleCounts,
    historyCounts,
    autoAssignCounts,
    durations,
    staleDefaultDays,
    connections: connectionsInput,
    roleGrants,
    clientArrival,
    outOfRule,
  } = input

  const otherById = new Map(
    (connectionsInput?.otherStates ?? []).map((o) => [o.id, o]),
  )
  const docById = new Map(documentTypes.map((d) => [d.id, d]))
  const stateById = new Map(states.map((s) => [s.id, s]))
  const avgByState = new Map(durations.map((d) => [d.stateId, d.avgDays]))

  // `sort_order` no tiene UNIQUE. Un empate deja la cadena sin orden estable y
  // hay que denunciarlo, no esconderlo: se marca cada fase involucrada.
  const orderSeen = new Map<number, number>()
  for (const s of states) {
    orderSeen.set(s.sort_order, (orderSeen.get(s.sort_order) ?? 0) + 1)
  }

  // Las esperas que otro flujo tiene puestas sobre las fases de éste, por fase esperada.
  // Sólo las de fase: «Llegó el vehículo» (`waitStateId = null`) no es una FK y no impide
  // borrar nada (se lista en las conexiones, no acá).
  const otherKind = connectionsInput?.otherKind ?? 'parts'
  const awaitedByState = new Map<string, FlowWaitLink[]>()
  for (const w of connectionsInput?.incomingWaits ?? []) {
    const waiter = otherById.get(w.stateId)
    const target = w.waitStateId != null ? stateById.get(w.waitStateId) : null
    if (!waiter || !target) {
      continue
    }
    const link: FlowWaitLink = {
      requirementId: w.id,
      stateFlow: w.flow ?? stateRefFlow(waiter, otherKind),
      stateId: waiter.id,
      stateName: waiter.name,
      stateSortOrder: waiter.sortOrder,
      waitFlow: kind,
      waitStateId: target.id,
      waitStateName: target.name,
      waitSortOrder: target.sort_order,
      waitRetired: !target.is_active,
      isBlocking: w.isBlocking,
      viaArrival: false,
    }
    awaitedByState.set(target.id, [
      ...(awaitedByState.get(target.id) ?? []),
      link,
    ])
  }

  const vms: FlowStateVM[] = states.map((state) => {
    // Un requisito es de documento, de dato o una espera a una fase del otro flujo
    // (`kind = 'wait'`, §3.2). Una espera cuyo destino no se puede nombrar (la fase
    // esperada no está en `connections.otherStates`) se muestra con su id: ocultarla
    // sería decir «esta fase no pide nada» cuando la base sí la frena.
    const reqs = requirements
      .filter((r) => r.state_id === state.id)
      .map((r): FlowRequirement => {
        const target = r.kind === 'wait' ? waitTargetOf(r) : null
        const other = target ? otherById.get(target.stateId) : undefined
        return {
          id: r.id,
          kind: r.kind as VehicleStateRequirementKind,
          wait: target
            ? {
                flow: target.flow,
                stateId: target.stateId,
                stateName: other?.name ?? target.stateId,
                retired: other ? !other.isActive : false,
              }
            : null,
          documentTypeId: r.document_type_id,
          documentTypeName: r.document_type_id
            ? (docById.get(r.document_type_id)?.name ?? '—')
            : null,
          fieldKey: r.field_key,
          fieldLabel: r.field_key ? flowFieldLabel(r.field_key) : null,
          isBlocking: r.is_blocking,
          notes: r.notes,
          minFiles: r.min_files,
          maxFiles: r.max_files,
          allowedMimeTypes: r.allowed_mime_types,
          ...(r.threshold_pct != null ? { thresholdPct: r.threshold_pct } : {}),
          ...(r.document_type_id &&
          docById.get(r.document_type_id)?.expiry_mode != null
            ? { documentTypeExpires: true as const }
            : {}),
        }
      })
      .sort(
        (a, b) =>
          Number(b.isBlocking) - Number(a.isBlocking) ||
          requirementName(a).localeCompare(requirementName(b), 'es'),
      )

    const incoming = transitions
      .filter((t) => t.to_state_id === state.id)
      .flatMap((t) => {
        const from = stateById.get(t.from_state_id)
        return from
          ? [
              {
                transitionId: t.id,
                state: from,
                allowedRoles: t.allowed_roles,
              },
            ]
          : []
      })
      .sort((a, b) => a.state.sort_order - b.state.sort_order)

    const outgoing = transitions
      .filter((t) => t.from_state_id === state.id)
      .flatMap((t) => {
        const to = stateById.get(t.to_state_id)
        return to ? [{ transitionId: t.id, state: to }] : []
      })
      .sort((a, b) => a.state.sort_order - b.state.sort_order)

    return {
      state,
      vehicles: vehicleCounts[state.id] ?? 0,
      inHistory: historyCounts[state.id] ?? 0,
      autoAssignCount: autoAssignCounts[state.id] ?? 0,
      requirements: reqs,
      blockingCount: reqs.filter((r) => r.isBlocking).length,
      awaitedBy: [...(awaitedByState.get(state.id) ?? [])].sort(byWaiter),
      incoming,
      outgoing,
      avgDays: avgByState.get(state.id) ?? null,
      staleDays: state.stale_after_days ?? staleDefaultDays,
      staleInherited: state.stale_after_days == null,
      duplicateOrder: (orderSeen.get(state.sort_order) ?? 0) > 1,
    }
  })

  const chain = vms.filter((v) => v.state.is_active && !v.state.is_final)
  const exits = vms.filter((v) => v.state.is_active && v.state.is_final)
  const retired = vms.filter((v) => !v.state.is_active)

  const chainRows: FlowStateVM[][] = []
  for (let i = 0; i < chain.length; i += CHAIN_ROW_SIZE) {
    chainRows.push(chain.slice(i, i + CHAIN_ROW_SIZE))
  }

  const connections = buildFlowConnections({
    kind,
    otherKind,
    vms,
    otherStates: connectionsInput?.otherStates ?? [],
    incomingWaits: connectionsInput?.incomingWaits ?? [],
    stateById,
  })

  return {
    kind,
    chain,
    exits,
    retired,
    byId: new Map(vms.map((v) => [v.state.id, v])),
    checks: [
      ...buildFlowChecks(chain, kind, rules, connections, vms),
      ...(kind === 'usa' ? buildCustomsAccessChecks(vms, roleGrants) : []),
      ...(kind === 'usa' ? buildClientArrivalChecks(clientArrival) : []),
      ...buildOutOfRuleChecks(vms, outOfRule, kind),
    ],
    connections,
    chainRows,
    totalVehiclesInChain: chain.reduce((acc, v) => acc + v.vehicles, 0),
  }
}

/**
 * Las esperas por la fase que espera (su orden y su nombre) y, a igualdad, por el flujo al que
 * esperan en el orden de las pestañas (Repuestos espera a USA y a China, C6) y por su nombre.
 */
const byWaiter = (a: FlowWaitLink, b: FlowWaitLink) =>
  a.stateSortOrder - b.stateSortOrder ||
  a.stateName.localeCompare(b.stateName, 'es') ||
  FLOW_ORDER.indexOf(a.waitFlow) - FLOW_ORDER.indexOf(b.waitFlow) ||
  a.waitStateName.localeCompare(b.waitStateName, 'es')

/** El orden en que se nombran y se agrupan los flujos: el de las pestañas (`FLOW_TABS`). */
export const FLOW_ORDER: readonly FlowKind[] = ['usa', 'china', 'parts']

/** Los flujos de vehículos: los que tienen una fase de llegada que «Llegó el vehículo» mira. */
const VEHICLE_FLOWS: readonly FlowKind[] = ['usa', 'china']

/**
 * Los flujos distintos de una lista, en el orden de las pestañas (USA, China, Repuestos).
 * Es la lista que nombran los textos del bloque «Conexiones» cuando la otra punta es más de
 * un flujo.
 */
export function distinctFlows(flows: readonly FlowKind[]): FlowKind[] {
  return FLOW_ORDER.filter((f) => flows.includes(f))
}

/** «USA», «USA y China»: los flujos de una frase, con el nombre con el que se los llama. */
export function flowsLabel(flows: readonly FlowKind[]): string {
  return distinctFlows(flows)
    .map((f) => FLOW_LABEL[f])
    .join(' y ')
}

/**
 * Las conexiones de un flujo (§3.7), **puras**, sobre los mismos `vms` que pinta la
 * pantalla: las esperas de sus fases hacia el otro flujo, las del otro flujo hacia las
 * suyas, y su fase de llegada. «Llegó el vehículo» (`project.vehicle_arrived`, un dato
 * y no una espera de fase, §3.5) entra a las dos listas como una espera más, con
 * `viaArrival`: apunta a la fase de llegada de **cada** flujo de vehículos que el otro
 * extremo trae —Repuestos mira a USA y a China, así que son dos enlaces, cada uno con la
 * fase de llegada marcada de su flujo o sin ella— y, desde el lado de un flujo de vehículos,
 * a la suya.
 */
function buildFlowConnections({
  kind,
  otherKind,
  vms,
  otherStates,
  incomingWaits,
  stateById,
}: {
  kind: FlowKind
  otherKind: FlowKind
  vms: FlowStateVM[]
  otherStates: FlowStateRef[]
  incomingWaits: IncomingWaitRow[]
  stateById: Map<string, VehicleState>
}): FlowConnections {
  const otherById = new Map(otherStates.map((o) => [o.id, o]))
  // Los flujos de la otra punta: los de sus fases, o —sin fases que los declaren— `otherKind`.
  const otherKinds = distinctFlows(
    otherStates.length > 0
      ? otherStates.map((o) => stateRefFlow(o, otherKind))
      : [otherKind],
  )
  // «Llegó el vehículo» espera a la llegada de cada flujo de vehículos presente; si no hay
  // ninguno (o es el caso de siempre, un solo `otherKind`), a la de `otherKind`.
  const arrivalFlows = otherKinds.filter((f) => VEHICLE_FLOWS.includes(f))
  const arrivalTargets = arrivalFlows.length > 0 ? arrivalFlows : [otherKind]
  const arrivalOf = (flow: FlowKind) =>
    otherStates.find(
      (o) => o.countsAsArrival && stateRefFlow(o, otherKind) === flow,
    ) ?? null
  const ownArrival = FLOW_STRUCTURE[kind].arrivalMarker
    ? (vms.find((v) => v.state.counts_as_parts_arrival) ?? null)
    : null

  const waits: FlowWaitLink[] = []
  for (const vm of vms) {
    for (const r of vm.requirements) {
      const base = {
        requirementId: r.id,
        stateFlow: kind,
        stateId: vm.state.id,
        stateName: vm.state.name,
        stateSortOrder: vm.state.sort_order,
        isBlocking: r.isBlocking,
      }
      if (r.wait) {
        waits.push({
          ...base,
          waitFlow: r.wait.flow,
          waitStateId: r.wait.stateId,
          waitStateName: r.wait.stateName,
          waitSortOrder: otherById.get(r.wait.stateId)?.sortOrder ?? null,
          waitRetired: r.wait.retired,
          viaArrival: false,
        })
      } else if (r.kind === 'field' && r.fieldKey === ARRIVAL_FIELD_KEY) {
        for (const flow of arrivalTargets) {
          const arrival = arrivalOf(flow)
          waits.push({
            ...base,
            waitFlow: flow,
            waitStateId: arrival?.id ?? null,
            waitStateName: arrival?.name ?? r.fieldLabel ?? '—',
            waitSortOrder: arrival?.sortOrder ?? null,
            waitRetired: arrival ? !arrival.isActive : false,
            viaArrival: true,
          })
        }
      }
    }
  }

  const awaitedBy: FlowWaitLink[] = []
  for (const w of incomingWaits) {
    const waiter = otherById.get(w.stateId)
    const target =
      w.waitStateId != null
        ? (stateById.get(w.waitStateId) ?? null)
        : (ownArrival?.state ?? null)
    if (!waiter || !target) {
      continue
    }
    awaitedBy.push({
      requirementId: w.id,
      stateFlow: w.flow ?? stateRefFlow(waiter, otherKind),
      stateId: waiter.id,
      stateName: waiter.name,
      stateSortOrder: waiter.sortOrder,
      waitFlow: kind,
      waitStateId: target.id,
      waitStateName: target.name,
      waitSortOrder: target.sort_order,
      waitRetired: !target.is_active,
      isBlocking: w.isBlocking,
      viaArrival: w.waitStateId == null,
    })
  }

  return {
    otherKind,
    otherKinds,
    waits: waits.sort(byWaiter),
    awaitedBy: awaitedBy.sort(byWaiter),
    arrivalState: ownArrival,
  }
}

/** Un par de esperas que se frenan entre sí: una de vehículo a repuestos y otra de repuestos a ese vehículo. */
export interface CrossedWaits {
  vehicleSide: FlowWaitLink
  partSide: FlowWaitLink
}

/**
 * **Esperas cruzadas** (§3.7): la base no impide armarlas, como no impide una fase sin
 * salida. Una fase de vehículo A espera —bloqueando— a que los repuestos lleguen a P, y
 * P espera —bloqueando— a que ese vehículo llegue a B. Si B es A o viene después, el
 * vehículo no puede llegar a B sin pasar por A, y no puede entrar a A hasta que los
 * repuestos lleguen a P, que no pueden entrar a P hasta que el vehículo llegue a B.
 *
 * **Sólo el cruce directo**: la fase que espera del lado de repuestos ES la esperada
 * por el vehículo. Una cadena más larga (una fase anterior de repuestos que también
 * espera) se frena igual, pero decidirlo exige suponer que el camino pasa por ella y
 * las transiciones pueden saltearla: no se avisa lo que no se puede afirmar. Una espera
 * que sólo avisa no frena y no cuenta. Las dos puntas se miran desde cualquier
 * pestaña: el mismo par aparece en la de USA y en la de Repuestos.
 */
export function findCrossedWaits(connections: FlowConnections): CrossedWaits[] {
  const all = [...connections.waits, ...connections.awaitedBy]
  const vehicleSide = all.filter(
    (l) =>
      l.isBlocking &&
      VEHICLE_FLOWS.includes(l.stateFlow) &&
      l.waitFlow === 'parts' &&
      l.waitStateId != null,
  )
  const partSide = all.filter(
    (l) =>
      l.isBlocking &&
      l.stateFlow === 'parts' &&
      VEHICLE_FLOWS.includes(l.waitFlow) &&
      l.waitSortOrder != null,
  )
  return vehicleSide.flatMap((v) =>
    partSide
      .filter(
        (p) =>
          p.stateId === v.waitStateId &&
          p.waitFlow === v.stateFlow &&
          (p.waitSortOrder as number) >= v.stateSortOrder,
      )
      .map((p) => ({ vehicleSide: v, partSide: p })),
  )
}

/**
 * La franja «Revisar».
 *
 * **Se cuenta sobre los mismos arrays que pinta la pantalla, nunca a mano.** Es
 * la regla que el propio prototipo deja escrita en su código: «un número que
 * contradice la fila de abajo es peor que no mostrarlo».
 *
 * Tono según `CLAUDE.md`: rojo = alerta, azul = informativo, verde = cerrado
 * bien. No hay ámbar porque no hay clase de badge ámbar en el tema, y el hue
 * suelto como texto no llega a 4.5:1 en oscuro.
 *
 * `allStates` son TODAS las fases del flujo con su modelo (activas, finales y jubiladas): el aviso
 * del contenedor (H9) recorre el grafo de transiciones, y `chain` (activas no finales) lo cortaría
 * en las salidas. Sin él se usa `chain`.
 */
export function buildFlowChecks(
  chain: FlowStateVM[],
  kind: FlowKind = 'usa',
  rules: FlowRules = resolveFlowRules(kind),
  connections?: FlowConnections,
  allStates: FlowStateVM[] = chain,
): FlowCheck[] {
  const checks: FlowCheck[] = []

  // China (D1): una salida hacia una fase jubilada no es una salida —`change_china_unit_state` no
  // deja mover a una fase inactiva— y la demora de China avisa a quien puede mover la unidad desde
  // su fase, así que una fase sin salida ACTIVA no le avisa a nadie: un error de configuración que,
  // con la demora encendida, quedaría invisible. USA y Repuestos cuentan cualquier salida, como siempre.
  const tieneSalida = (v: FlowStateVM) =>
    kind === 'china'
      ? v.outgoing.some((o) => o.state.is_active)
      : v.outgoing.length > 0
  const sinSalida = chain.filter((v) => !tieneSalida(v))
  if (sinSalida.length > 0) {
    const soloJubiladas = (sinSalida[0]?.outgoing.length ?? 0) > 0
    checks.push({
      key: 'sin-salida',
      tone: 'rust',
      label:
        sinSalida.length === 1
          ? `«${sinSalida[0]?.state.name}» no tiene salida${soloJubiladas ? ' activa: sólo sale a fases jubiladas' : ''}`
          : `${sinSalida.length} fases sin salida`,
    })
  } else {
    checks.push({
      key: 'sin-salida',
      tone: 'pine',
      label: 'Ninguna fase quedó sin salida',
    })
  }

  const duplicadas = chain.filter((v) => v.duplicateOrder)
  if (duplicadas.length > 0) {
    checks.push({
      key: 'orden-duplicado',
      tone: 'rust',
      label: `${duplicadas.length} fases comparten número de orden`,
    })
  }

  const inalcanzables = chain.filter(
    (v) => v.incoming.length === 0 && !v.state.is_initial,
  )
  if (inalcanzables.length > 0) {
    checks.push({
      key: 'inalcanzable',
      tone: 'rust',
      label:
        inalcanzables.length === 1
          ? `A «${inalcanzables[0]?.state.name}» no se llega desde ninguna fase`
          : `${inalcanzables.length} fases son inalcanzables`,
    })
  }

  const acumula = [...chain].sort((a, b) => b.vehicles - a.vehicles)[0]
  if (acumula && acumula.vehicles >= 20) {
    checks.push({
      key: 'acumula',
      tone: 'rust',
      label: `${acumula.state.name} acumula ${countNoun(kind, acumula.vehicles)}`,
    })
  }

  // El umbral de demora sólo existe con la alerta encendida (y soportada).
  const heredan = rules.stale_alert
    ? chain.filter((v) => v.staleInherited).length
    : 0
  if (heredan > 0) {
    checks.push({
      key: 'umbral',
      tone: 'copper',
      label:
        heredan === chain.length
          ? `Las ${chain.length} fases usan el umbral por defecto`
          : `${heredan} de ${chain.length} fases usan el umbral por defecto`,
    })
  }

  const sinRequisito = chain.filter((v) => v.requirements.length === 0).length
  if (sinRequisito > 0) {
    checks.push({
      key: 'sin-requisito',
      tone: 'copper',
      label: `${sinRequisito} de ${chain.length} fases no piden ningún documento`,
    })
  }

  const soloAvisan = chain.filter(
    (v) => v.requirements.length > 0 && v.blockingCount === 0,
  ).length
  if (soloAvisan > 0) {
    checks.push({
      key: 'solo-avisan',
      tone: 'copper',
      label: `${soloAvisan} fases piden documentos que no bloquean nada`,
    })
  }

  if (connections) {
    checks.push(...buildWaitChecks(connections))
  }

  checks.push(...buildContainerChecks(allStates, kind))

  return checks
}

/**
 * Las fases ACTIVAS alcanzables desde `from` siguiendo las transiciones, sin entrar nunca a las
 * jubiladas ni a `skip`. Las de partida cuentan como alcanzadas (salvo que no sean activas o sean
 * `skip`).
 */
function reachableFrom(
  from: readonly string[],
  active: ReadonlyMap<string, FlowStateVM>,
  skip: string | null,
): Set<string> {
  const seen = new Set<string>()
  const stack: string[] = []
  const visit = (id: string) => {
    if (id !== skip && active.has(id) && !seen.has(id)) {
      seen.add(id)
      stack.push(id)
    }
  }
  from.forEach(visit)
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const o of active.get(id)?.outgoing ?? []) {
      visit(o.state.id)
    }
  }
  return seen
}

/**
 * **El contenedor que ninguna fase del camino deja asignar** (H9). Una fase activa P que pide el
 * contenedor para entrar —un requisito de dato bloqueante cuya clave es una de
 * `containerAssignment.fieldKeys` del flujo— sólo se puede cumplir si, ANTES de entrar, alguien lo
 * asignó en una fase con la marca «Se puede asignar contenedor» encendida. Se avisa cuando no hay
 * ninguna que sirva.
 *
 * Definición: se recorre el grafo de transiciones sólo entre fases ACTIVAS. R son las fases
 * alcanzables desde las iniciales SIN pasar por P (las iniciales cuentan como alcanzadas). Hay camino
 * bueno si alguna Q de R, distinta de P, tiene la marca encendida y desde ella P es alcanzable. Una
 * P inicial no se avisa: nadie «entra» a una inicial por la RPC de cambio de fase. Un requisito que
 * sólo avisa no frena a nadie y no cuenta. Una sola entrada para todas: cuenta cuántas fases y
 * nombra la primera cuando es una. Nace sólo cuando hay algo que decir: con la marca encendida en
 * todas (el valor inicial) la franja es la de siempre.
 */
function buildContainerChecks(
  allStates: readonly FlowStateVM[],
  kind: FlowKind,
): FlowCheck[] {
  const { fieldKeys } = FLOW_STRUCTURE[kind].containerAssignment
  const active = new Map(
    allStates.filter((v) => v.state.is_active).map((v) => [v.state.id, v]),
  )
  const asked = (v: FlowStateVM) =>
    v.requirements.filter(
      (r) =>
        r.kind === 'field' &&
        r.isBlocking &&
        r.fieldKey != null &&
        fieldKeys.includes(r.fieldKey),
    )
  const initials = [...active.values()]
    .filter((v) => v.state.is_initial)
    .map((v) => v.state.id)

  const unreachable = [...active.values()].filter((p) => {
    if (p.state.is_initial || asked(p).length === 0) {
      return false
    }
    const before = reachableFrom(initials, active, p.state.id)
    return ![...before].some(
      (id) =>
        active.get(id)?.state.allows_container_assignment === true &&
        reachableFrom([id], active, null).has(p.state.id),
    )
  })
  const first = unreachable[0]
  if (!first) {
    return []
  }

  const names = [
    ...new Set(
      unreachable.flatMap((p) =>
        asked(p).map((r) => `«${requirementName(r)}»`),
      ),
    ),
  ].join(' y ')
  return [
    {
      key: 'contenedor-inalcanzable',
      tone: 'rust',
      label:
        unreachable.length === 1
          ? `«${first.state.name}» pide ${names} para entrar, pero ninguna fase del camino hasta ahí deja asignar contenedor: encendé «Se puede asignar contenedor» en una fase anterior`
          : `${unreachable.length} fases piden ${names} para entrar, pero ninguna fase del camino hasta ahí deja asignar contenedor`,
    },
  ]
}

/**
 * Los dos avisos de las esperas (§3.7). Nacen sólo cuando hay algo que decir —no hay un
 * «todo bien» verde—, así que sin esperas la franja es la de siempre.
 */
function buildWaitChecks(connections: FlowConnections): FlowCheck[] {
  const checks: FlowCheck[] = []

  const crossed = findCrossedWaits(connections)
  const first = crossed[0]
  if (first) {
    const { vehicleSide: v, partSide: p } = first
    checks.push({
      key: 'esperas-cruzadas',
      tone: 'rust',
      label:
        crossed.length === 1
          ? `Esperas cruzadas: «${v.stateName}» (${FLOW_LABEL[v.stateFlow]}) espera a «${p.stateName}» (${FLOW_LABEL[p.stateFlow]}) y ésa espera a «${p.waitStateName}» (${FLOW_LABEL[p.waitFlow]}): se frenan entre sí`
          : `${crossed.length} pares de esperas cruzadas se frenan entre sí`,
    })
  }

  // Sólo las de ESTE flujo hacia una fase jubilada del otro: la persona que mira esta
  // pestaña es la que puede quitarlas. Que alguien espere a una fase jubilada de ÉSTE
  // flujo lo dice el inspector de esa fase («la esperan N fases»).
  const retired = connections.waits.filter((w) => w.waitRetired)
  const firstRetired = retired[0]
  if (firstRetired) {
    checks.push({
      key: 'espera-jubilada',
      tone: retired.some((w) => w.isBlocking) ? 'rust' : 'copper',
      label:
        retired.length === 1
          ? `«${firstRetired.stateName}» espera a «${firstRetired.waitStateName}» de ${FLOW_LABEL[firstRetired.waitFlow]}, que está jubilada`
          : `${retired.length} esperas apuntan a fases jubiladas`,
    })
  }

  return checks
}

/** Los tres grupos que `buildFlowModel` reparte, en el mismo orden que los pinta la pantalla. */
export type FlowGroup = 'chain' | 'exits' | 'retired'

/**
 * El orden mostrado de punta a punta: cadena, luego salidas, luego jubilados.
 * Es el mismo criterio que ya usaba `FlowList` armado a mano (`[...chain,
 * ...exits, ...retired]`); vive acá para que `flow-inspector.tsx` pueda
 * calcular con qué fases es "contigua" una fase dada (para el chequeo de
 * color de `flow-color.ts`) sin duplicar el criterio.
 */
export function flowDisplayOrder(model: FlowModel): FlowStateVM[] {
  return [...model.chain, ...model.exits, ...model.retired]
}

/**
 * Aplica un orden local (ids en el orden nuevo) sobre un grupo ya calculado
 * por `buildFlowModel`, para repintar el arrastre antes de que vuelva la
 * confirmación del servidor. `overrideIds` tiene que ser una permutación
 * completa de `vms` — si no lo es (no debería pasar: se arma a partir del
 * mismo grupo que se está reordenando), se ignora en vez de arriesgar perder
 * una fila.
 */
export function applyOrderOverride(
  vms: readonly FlowStateVM[],
  overrideIds: readonly string[],
): FlowStateVM[] {
  if (overrideIds.length !== vms.length) {
    return [...vms]
  }
  const byId = new Map(vms.map((v) => [v.state.id, v]))
  const reordered = overrideIds.flatMap((id) => {
    const vm = byId.get(id)
    return vm ? [vm] : []
  })
  return reordered.length === vms.length ? reordered : [...vms]
}

/** Una razón concreta por la que una fase no se puede borrar de verdad. */
export interface StateDeletionBlocker {
  key: 'initial' | 'vehicles' | 'history' | 'auto-assign' | 'awaited'
  label: string
}

/**
 * Las cuatro condiciones que `delete_vehicle_state` exige, en TypeScript, para
 * que el diálogo pueda explicar el motivo con el número concreto ANTES de
 * llamar a la RPC — no para reemplazarla: la RPC reafirma las cuatro igual
 * (es la que de verdad decide, y la que cubre la carrera de "alguien la usó
 * entre el render y el click"), esto es sólo la vista previa.
 *
 * Vacío ⇒ se puede borrar de verdad.
 */
export function stateDeletionBlockers(
  vm: FlowStateVM,
  kind: FlowKind = 'usa',
): StateDeletionBlocker[] {
  const blockers: StateDeletionBlocker[] = []
  const { one, many } = FLOW_STRUCTURE[kind].noun
  const f = nounForms(kind)
  const plural = (n: number) => (n === 1 ? one : many)

  if (vm.state.is_initial) {
    blockers.push({
      key: 'initial',
      label: `Es la fase inicial: ${f.todo} ${one} ${f.nuevo} entra por acá.`,
    })
  }
  if (vm.vehicles > 0) {
    blockers.push({
      key: 'vehicles',
      label: `${vm.vehicles} ${plural(vm.vehicles)} ${
        vm.vehicles === 1 ? 'está' : 'están'
      } acá ahora.`,
    })
  }
  if (vm.inHistory > 0) {
    blockers.push({
      key: 'history',
      label: `${vm.inHistory} ${plural(vm.inHistory)} la ${
        vm.inHistory === 1 ? 'tiene' : 'tienen'
      } en su historial.`,
    })
  }
  if (vm.autoAssignCount > 0) {
    blockers.push({
      key: 'auto-assign',
      label: `${vm.autoAssignCount} ${plural(vm.autoAssignCount)} la ${
        vm.autoAssignCount === 1 ? 'usa' : 'usan'
      } para autoclasificación de subasta.`,
    })
  }
  if (vm.awaitedBy.length > 0) {
    const n = vm.awaitedBy.length
    const names = [...new Set(vm.awaitedBy.map((w) => `«${w.stateName}»`))]
    // En el orden de las pestañas, no en el de quien espera primero: «USA y China».
    const flows = flowsLabel(vm.awaitedBy.map((w) => w.stateFlow))
    blockers.push({
      key: 'awaited',
      label: `La ${n === 1 ? 'espera' : 'esperan'} ${n} fase${n === 1 ? '' : 's'} de ${flows} (${names.join(', ')}): hay que quitar esas esperas en la pestaña de ese flujo.`,
    })
  }

  return blockers
}

/**
 * Lo que se lleva puesto el borrado de una fase, para que el diálogo lo cuente
 * ANTES de confirmar. **Es lo que `delete_vehicle_state` y `delete_part_state`
 * cascadean** (B2b, 20261002150000: repuestos dejó de rechazar y cascadea como
 * vehículos): las transiciones de entrada y de salida y los requisitos propios.
 * Los roles concedidos a la fase de repuestos también se van, pero no son
 * configuración que alguien arme a ojo: quedan por nombre en la auditoría.
 *
 * Las transiciones de una fase hacia sí misma no existen (CHECK), así que
 * `incoming + outgoing` no cuenta ninguna dos veces.
 */
export interface StateCascade {
  transitions: number
  requirements: number
  /** «2 transiciones y 1 requisito», o `null` si no se va nada. */
  label: string | null
}

export function stateCascade(vm: FlowStateVM): StateCascade {
  const transitions = vm.incoming.length + vm.outgoing.length
  const requirements = vm.requirements.length
  const parts = [
    transitions > 0
      ? transitions === 1
        ? '1 transición'
        : `${transitions} transiciones`
      : null,
    requirements > 0
      ? `${requirements} requisito${requirements === 1 ? '' : 's'}`
      : null,
  ].filter((p): p is string => p != null)
  return {
    transitions,
    requirements,
    label: parts.length > 0 ? parts.join(' y ') : null,
  }
}

/** Un tipo de documento con su uso real, para la administración del catálogo. */
export interface DocumentTypeUsage {
  id: string
  name: string
  description: string | null
  isActive: boolean
  sortOrder: number
  /** Fases que lo piden, bloqueante o no. */
  phaseCount: number
  /** De esas, cuántas lo piden como bloqueante — jubilar no las afloja. */
  blockingPhaseCount: number
  /** `vehicle_documents` no borrados que lo usan. */
  documentCount: number
  /** Todas las filas, incluso las ocultas por RLS; cero permite borrar. */
  documentReferenceCount: number
  /** Paso 5: si vence y cómo (`expiry_mode` y los días). `null` = no vence. */
  expiry: DocumentTypeExpiry | null
  /** El `updated_at` que se leyó: `set_document_type_expiry` responde PT409 si ya no es éste. */
  updatedAt: string
}

/**
 * El mismo predicado que reafirma `delete_document_type`: ningún requisito y
 * ninguna fila documental histórica. `documentCount` no alcanza porque RLS
 * omite borrados suaves y documentos de vehículos en papelera.
 */
export function canDeleteDocumentType(doc: DocumentTypeUsage): boolean {
  return doc.phaseCount === 0 && doc.documentReferenceCount === 0
}

/**
 * El catálogo completo de tipos de documento con su uso real, para
 * `/configuracion/flujos` → administrar catálogo. A diferencia de
 * `FlowStateVM.requirements` (que sólo ve los tipos que la fase SELECCIONADA
 * pide), esto recorre el catálogo entero — es lo que hace visibles los tipos
 * que ninguna fase pide hoy.
 *
 * Jubilar un tipo no afloja nada: `change_vehicle_state()` no mira
 * `document_types.is_active`, sólo `is_blocking` y si hay un
 * `vehicle_documents` aprobado. Por eso `blockingPhaseCount` es la cifra que
 * la pantalla tiene que mostrar ANTES de jubilar — no cambia el
 * comportamiento del motor, pero si nadie la ve, jubilar un tipo que 3 fases
 * piden como bloqueante parece "sin efecto" cuando en realidad esas 3 fases
 * lo van a seguir exigiendo igual.
 */
export function buildDocumentTypeCatalog(
  documentTypes: DocumentType[],
  requirements: FlowRequirementRow[],
  documentUsageCounts: Record<string, number>,
  documentReferenceCounts: Record<string, number> = documentUsageCounts,
): DocumentTypeUsage[] {
  const phaseCounts = new Map<string, number>()
  const blockingCounts = new Map<string, number>()
  for (const r of requirements) {
    // Un requisito `kind = 'field'` (A5a) no tiene document_type_id: no suma
    // al catálogo de documentos.
    if (r.document_type_id == null) {
      continue
    }
    phaseCounts.set(
      r.document_type_id,
      (phaseCounts.get(r.document_type_id) ?? 0) + 1,
    )
    if (r.is_blocking) {
      blockingCounts.set(
        r.document_type_id,
        (blockingCounts.get(r.document_type_id) ?? 0) + 1,
      )
    }
  }

  return [...documentTypes]
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es'),
    )
    .map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      isActive: d.is_active,
      sortOrder: d.sort_order,
      phaseCount: phaseCounts.get(d.id) ?? 0,
      blockingPhaseCount: blockingCounts.get(d.id) ?? 0,
      documentCount: documentUsageCounts[d.id] ?? 0,
      documentReferenceCount: documentReferenceCounts[d.id] ?? 0,
      expiry: documentTypeExpiry(d),
      updatedAt: d.updated_at,
    }))
}

/** «Bill of Lading · Póliza de transporte (solo avisa)», como la vista Lista. */
export function formatRequirements(reqs: FlowRequirement[]): string {
  if (reqs.length === 0) {
    return 'Nada'
  }
  return reqs
    .map((r) =>
      r.isBlocking ? requirementName(r) : `${requirementName(r)} (solo avisa)`,
    )
    .join(' · ')
}
