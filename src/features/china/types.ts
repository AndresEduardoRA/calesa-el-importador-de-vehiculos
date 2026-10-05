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
  /**
   * `allows_container_assignment` (H9): `false` = en esta fase no se pone, no se cambia ni se vacía el
   * contenedor de la unidad. Opcional porque `ChinaState` se arma en varios sitios que no lo
   * necesitan (el bloque de la cotización, la hoja): sólo lo trae `getChinaStates()` —la ficha y la
   * hoja de contenedores, que son quienes lo anticipan—. Ausente = no se sabe, no se anticipa nada;
   * quien decide es la base.
   */
  allowsContainerAssignment?: boolean
}

/** Una salida permitida (`china_unit_state_transitions`). */
export interface ChinaTransition {
  fromStateId: string
  toStateId: string
}

/**
 * Lo que una fase pide para ENTRAR (`china_unit_state_requirements`): un dato de la unidad
 * (`kind = 'field'`, `fieldKey` del catálogo `unit.*`), una espera a una fase de Repuestos
 * (`kind = 'wait'`) o un documento aprobado (`kind = 'document'`, C5: su tipo, la cantidad y los
 * formatos). Las columnas de documento van en su valor neutro en los otros dos.
 */
export interface ChinaRequirement {
  id: string
  stateId: string
  kind: 'field' | 'wait' | 'document'
  fieldKey: string | null
  waitPartStateId: string | null
  /** Sólo un documento: el tipo del catálogo propio de China. */
  documentTypeId: string | null
  /** Su nombre, para mostrarlo (`«BL»`); `null` salvo en un documento. */
  documentTypeName: string | null
  /** Sólo un documento: cuántos aprobados hacen falta (1 en los demás). */
  minFiles: number
  /** Sólo un documento: el tope de aprobados; `null` = sin tope. */
  maxFiles: number | null
  /** Sólo un documento: los formatos que cuentan; `null` = los del bucket. */
  allowedMimeTypes: string[] | null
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
  /** `china.document.write` (C5): subir, aprobar, rechazar y borrar los documentos de una unidad. */
  canWriteDocuments: boolean
  /** `china.catalog.write` (C5): editar los tipos de documento de China. */
  canWriteCatalog: boolean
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
 * Una unidad EN CURSO de un contenedor que está en una fase con «Se puede asignar contenedor»
 * apagada (H9): por ella `set_china_container_transport` rechaza editar el contenedor entero.
 */
export interface ContainerLockedUnit {
  id: string
  modelLabel: string
  vin: string | null
  /** Nombre de la fase en la que está hoy. */
  phaseName: string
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
  /**
   * Cuántos repuestos EN CURSO viajan con las unidades que la hoja muestra de este contenedor (C6,
   * §2.3, §5.4). `null` = quien mira no lee repuestos (`parts.project.read`): no se sabe, y la
   * hoja no dice «0». Ausente = una fuente que no lo trae.
   */
  partCount?: number | null
  /**
   * Las unidades EN CURSO del contenedor (se vean o no, como las que la edición escribe) que están
   * en una fase donde no se asigna contenedor, en el orden de la base (por id). Vacía = se puede
   * editar el contenedor entero (H9).
   */
  lockedUnits: ContainerLockedUnit[]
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
  /**
   * El grafo de transiciones entre fases: «Marcar llegó» ofrece sólo los destinos a los que deja ir
   * desde las fases de las unidades marcadas. Es configuración (unas decenas de filas), no una
   * lista por unidad: se lee entera.
   */
  transitions: ChinaTransition[]
  /** La lectura de unidades topó con el máximo de filas de la API: se dice, no se disimula. */
  unitsTruncated: boolean
}

/** El resultado de «Marcar llegó»: una fila por unidad, como el lote de `/china`. */
export type ConfirmContainerArrivalResult =
  { outcomes: ChinaMoveOutcome[] } | { error: string }

/** El resultado de editar el transporte de un contenedor: cuántas unidades se escribieron. */
export type SaveContainerTransportResult =
  { ok: true; written: number } | { error: string; conflict?: boolean }

// ── El catálogo de tipos de documento (C5, `/china/tipos-de-documento`) ──────

/** Un tipo de documento de China (`china_document_types`), con la forma de una entrada de catálogo. */
export interface DocumentTypeEntry {
  id: string
  name: string
  description: string | null
  sortOrder: number
  isActive: boolean
}

/** El catálogo ya leído: sus valores y, sólo para quien puede editarlo, cuántas filas usa cada uno. */
export interface DocumentTypeCatalog {
  entries: DocumentTypeEntry[]
  referenceCounts: Record<string, number>
}

/** El resultado de una action del catálogo: `error` legible (el de la base, en castellano) o `ok`. */
export interface CatalogActionResult {
  ok?: boolean
  error?: string
}

// ── Vincular una unidad a un proyecto de repuestos (C6) ──────────────────────────────────────────

/**
 * Una unidad como la ofrece el selector del alta de un proyecto de repuestos
 * (`searchChinaUnits`): su rótulo con el lugar en la venta, el VIN y el cliente para reconocerla, y
 * si ya tiene proyecto (una unidad tiene uno solo: se ofrece igual, deshabilitada, para que se vea
 * por qué no se puede elegir).
 */
export interface ChinaUnitSearchItem {
  id: string
  label: string
  vin: string | null
  clientName: string
  stateName: string | null
  stateColor: string | null
  hasProject: boolean
}

export interface ChinaUnitSearchPage {
  items: ChinaUnitSearchItem[]
  hasMore: boolean
}

/** Lo que el alta de un proyecto guarda de la unidad elegida. */
export type ChinaUnitPick = {
  id: string
  label: string
  clientName: string
} | null

/** La unidad que un proyecto vincula, tal como se lee hoy (para la foto y para la cabecera). */
export interface UnitForProject {
  id: string
  label: string
  vin: string | null
  clientName: string
  clientPhone: string | null
}
