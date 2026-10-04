/**
 * Tipos transversales de la feature `china` (C3). Lo que la hoja, la ficha y el bloque de la
 * cotización comparten; lo que es de un solo componente vive junto a él.
 */

/** Una fase del flujo China (`china_unit_states`), con lo que las pantallas usan. */
export interface ChinaState {
  id: string
  name: string
  color: string
  isInitial: boolean
  isFinal: boolean
  isActive: boolean
  sortOrder: number
}

/** Una salida permitida (`china_unit_state_transitions`). */
export interface ChinaTransition {
  fromStateId: string
  toStateId: string
}

/**
 * Lo que una fase pide para ENTRAR (`china_unit_state_requirements`): un dato de la unidad
 * (`kind = 'field'`, `fieldKey` del catálogo `unit.*`) o una espera a una fase de Repuestos
 * (`kind = 'wait'`). Los documentos llegan con C5.
 */
export interface ChinaRequirement {
  id: string
  stateId: string
  kind: 'field' | 'wait'
  fieldKey: string | null
  waitPartStateId: string | null
  isBlocking: boolean
}

/** El transporte de una unidad (`china_unit_transport`), con los nombres ya resueltos. */
export interface UnitTransport {
  carrierId: string | null
  carrierName: string | null
  originPortId: string | null
  originPortName: string | null
  destinationPortId: string | null
  destinationPortName: string | null
  container: string | null
  booking: string | null
  departedAt: string | null
  eta: string | null
  notes: string | null
}

export const EMPTY_TRANSPORT: UnitTransport = {
  carrierId: null,
  carrierName: null,
  originPortId: null,
  originPortName: null,
  destinationPortId: null,
  destinationPortName: null,
  container: null,
  booking: null,
  departedAt: null,
  eta: null,
  notes: null,
}

/** Una unidad como la dibuja la hoja de `/china`. */
export interface ChinaUnitRow {
  id: string
  quoteId: string | null
  /** La foto del modelo al crear (`model_label`). */
  modelLabel: string
  vin: string | null
  clientName: string
  stateId: string
  transport: UnitTransport
  /** «Unidad 2 de 3»: su lugar entre las de su venta y cuántas cubre la venta; `null` sin cotización. */
  ordinal: UnitOrdinal | null
}

/** El lugar de una unidad en su venta. `position` empieza en 1. */
export interface UnitOrdinal {
  position: number
  total: number
}

/** Qué puede hacer quien mira (de `getEffectivePermissions()`). */
export interface ChinaPermissions {
  canWrite: boolean
  canAdvance: boolean
  canConfigureFlow: boolean
}

/** El resultado de una action que no devuelve datos. */
export type ChinaActionResult =
  { ok: true } | { error: string; conflict?: boolean }

/** Una fila del resultado del lote (`change_china_units_state`). */
export interface ChinaMoveOutcome {
  unitId: string
  ok: boolean
  /** SQLSTATE de por qué no se movió; `null` si se movió. */
  errorCode: string | null
  reason: string | null
  /** `PT409`: otra persona la movió antes. */
  conflict: boolean
}

export type MoveChinaUnitsResult =
  { outcomes: ChinaMoveOutcome[] } | { error: string }

/** Una entrada del historial de una unidad. */
export interface ChinaHistoryEntry {
  id: string
  fromStateId: string | null
  toStateId: string
  note: string | null
  changedAt: string
  changedByName: string | null
}

/** Una espera a Repuestos que aplica a una unidad (`china_unit_waits`). */
export interface ChinaUnitWait {
  requirementId: string
  stateId: string
  isBlocking: boolean
  pending: number
  label: string
}

/** Las unidades de una venta, para el bloque de la cotización. */
export interface QuoteChinaUnit {
  id: string
  stateId: string
  ordinal: UnitOrdinal
}

/** Qué ve y qué hace quien mira una cotización China en cuanto a sus unidades (`china.unit.read` / `china.unit.write`). */
export interface QuoteChinaAccess {
  /** `china.unit.read`: ve «2 de 3» y los enlaces a las unidades. */
  canRead: boolean
  /** `china.unit.write`: anota cuántas cubre la venta y crea las unidades. */
  canWrite: boolean
}

/** Una unidad dentro de la tarjeta de un contenedor (`/china/contenedores`, C4). */
export interface ContainerUnitRow {
  id: string
  modelLabel: string
  vin: string | null
  clientName: string
  stateId: string
  /** «Unidad 2 de 3»; `null` si la unidad ya no tiene cotización. */
  ordinal: UnitOrdinal | null
  transport: UnitTransport
}

/**
 * Un contenedor de la hoja (`china_container_groups`): una fila por número, con las unidades que
 * la pantalla muestra y lo que hace falta para editarlo entero.
 */
export interface ContainerGroup {
  /** La primera escritura del número; todas las demás son el mismo contenedor. */
  container: string
  firstDeparted: string | null
  lastDeparted: string | null
  firstEta: string | null
  lastEta: string | null
  /**
   * Las unidades **en curso** del contenedor (fase no final): las que una edición del transporte
   * escribe. Sale de la base y no mira el filtro de fase: una hoja que muestra una sola fase igual
   * escribe todas.
   */
  editableCount: number
  /**
   * El mayor `updated_at` del transporte de esas unidades, tal como se leyó: es el
   * `p_expected_updated_at` de la edición (si cambió, `PT409`). `null` si no hay unidades en curso.
   */
  lastUpdatedAt: string | null
  /** Sólo las unidades de las fases que la hoja mira. */
  units: ContainerUnitRow[]
  /**
   * El transporte de las unidades en curso (todas, se vean o no): lo que el modal de edición
   * muestra como valor común o «varía».
   */
  editableTransports: UnitTransport[]
}

/** Lo que devuelve la query de la hoja de contenedores. */
export interface ContainersData {
  groups: ContainerGroup[]
  total: number
  page: number
  pageSize: number
  states: ChinaState[]
  /** La lectura de unidades topó con el máximo de filas de la API: se dice, no se disimula. */
  unitsTruncated: boolean
}

/** El resultado de «Marcar llegó»: una fila por unidad, como el lote de `/china`. */
export type ConfirmContainerArrivalResult =
  { outcomes: ChinaMoveOutcome[] } | { error: string }

/** El resultado de editar el transporte de un contenedor: cuántas unidades se escribieron. */
export type SaveContainerTransportResult =
  { ok: true; written: number } | { error: string; conflict?: boolean }
