import type { EntityOutOfRule } from '@/lib/phase-out-of-rule'
import type { PartsCatalogKey } from './lib/parts-catalogs'
import type { MoveOutcome } from './lib/batch-move'
import type { ProjectKind, VehicleDisplay } from './lib/vehicle-display'
import type {
  ItemFieldKey,
  ItemFieldValue,
  ItemOptionsSource,
  TransportSource,
} from './lib/item-fields'
import type { TimelineEntry } from './lib/item-timeline'
import type {
  DocumentRequirement,
  DocumentTypeOption,
  PartDocument,
  ProjectWait,
} from './lib/item-documents'
import type { VehicleArrival } from './lib/vehicle-arrival'
import type {
  MarginRow,
  MoneyByCurrency,
  PartCurrency,
  PartsExchangeRate,
} from './lib/money'
import type { PaymentFieldKey, PurchaseFieldKey } from './lib/cost-fields'
import type { QuoteSnapshot } from './quote/lib/quote-snapshot'
import type { DraftLine } from './quote/lib/quote-lines'
import type { QuoteVehicleHeader } from './quote/lib/quote-vehicle'

/** Resultado de una server action de esta feature (mismo contrato que
 *  `ActionResult` de logística: `error` legible o `ok`). */
export interface ActionResult {
  ok?: boolean
  error?: string
}

/** Un valor de cualquiera de los cinco catálogos (misma forma en las cinco
 *  tablas). */
export interface PartsCatalogEntry {
  id: string
  name: string
  description: string | null
  sortOrder: number
  isActive: boolean
}

/** Un catálogo ya leído: sus valores en orden y, sólo para quien puede
 *  borrar, cuántas filas referencia cada uno (`id` → cantidad). */
export interface PartsCatalogData {
  key: PartsCatalogKey
  entries: PartsCatalogEntry[]
  referenceCounts: Record<string, number>
}

/** Lo que la feature necesita saber del usuario. Los componentes lo reciben
 *  por props y nunca comparan `role`. */
export interface PartsPermissions {
  /** `parts.catalog.write`: editar los catálogos. */
  canWriteCatalog: boolean
  /** `parts.project.write`: crear proyectos (el alta de «Pedidos»). */
  canWriteProject: boolean
  /** `parts.item.advance`: seleccionar repuestos y moverlos de fase por lote. */
  canAdvanceItems: boolean
  /** Puede abrir `/configuracion/flujos` para armar las fases. */
  canConfigureFlow: boolean
  /** `parts.document.write`: subir, aprobar, rechazar y borrar los archivos de un repuesto (B6). */
  canWriteDocuments: boolean
  /** `parts.cost.read`: ver compras, pagos y márgenes (B7). Sin ella no hay sección ni ruta, y la API no devuelve un costo. */
  canReadCosts: boolean
  /** `parts.cost.write`: registrar, editar y borrar compras y pagos (B7). */
  canWriteCosts: boolean
  /** `parts.quote.write`: armar y aceptar cotizaciones de repuestos (B10). Sin ella no hay «Cotizar repuestos». */
  canQuote: boolean
}

// ── Pedidos (`/repuestos`, B4a) ─────────────────────────────────────────────

/**
 * Un repuesto (una fila de la hoja), ya con los nombres resueltos: los
 * componentes no reciben ids de catálogo ni de empresa, sólo lo que se dibuja.
 * Son las columnas de la hoja (`PEDIDOS_COLUMNS`); el resto de los campos vive
 * en el drawer del proyecto. Ningún costo (`part_items` no tiene ninguno: `price` es el precio al cliente).
 */
export interface PedidoItemRow {
  id: string
  description: string
  price: number | null
  /** La moneda del precio (USD | BOB): cada monto lleva la suya. */
  priceCurrency: PartCurrency
  tracking: string | null
  stateId: string
  stateName: string
  stateColor: string
  orderedAt: string | null
  workshop: string | null
  usWarehouse: string | null
  supplier: string | null
  mode: string | null
  container: string | null
  departedAt: string | null
  eta: string | null
  workshopArrivedAt: string | null
  apExpiresAt: string | null
  originOrder: string | null
  notes: string | null
  /** El repuesto está en stock (B8): sólo llega a la hoja con «Incluir stock». */
  surplus: boolean
}

/** El bloque de un vehículo: su fila separadora y sus repuestos. */
export interface PedidoGroup {
  projectId: string
  /** `loose_sale` = una venta suelta (B8): sin vehículo; la fila separadora dice «Venta suelta». */
  kind: ProjectKind
  /** Repuestos de este proyecto que están en stock y la hoja esconde (B8). 0 con «Incluir stock». */
  stockCount: number
  /** El proyecto está cerrado (archivado): sólo llega a la hoja con «Incluir cerrados», y con la marca. */
  closed: boolean
  vehicle: VehicleDisplay
  clientName: string
  clientPhone: string | null
  /** La llegada del vehículo (B5, §8): la regla es de la base. */
  arrival: VehicleArrival | null
  items: PedidoItemRow[]
}

/** Una fase de repuestos, para mostrar y para elegir destino del lote. */
export interface PedidoState {
  id: string
  name: string
  color: string
  isActive: boolean
  isFinal: boolean
  /** Fase en la que entra un repuesto nuevo (el alta pide elegir si hay más de una). */
  isInitial: boolean
  /**
   * H9: `false` = en esta fase no se asigna contenedor (no se pone, no se cambia ni se vacía). Es la
   * marca de la fase (`part_states.allows_container_assignment`); la hace cumplir la base y la
   * pantalla sólo la anticipa.
   */
  allowsContainerAssignment: boolean
}

export interface PedidosData {
  groups: PedidoGroup[]
  /** Vehículos (proyectos) que cumplen los filtros: el total de la paginación. */
  total: number
  page: number
  pageSize: number
  states: PedidoState[]
  /** ¿Existe algún proyecto, sin filtros? Distingue «nada cargado» de «el filtro no dejó nada». */
  hasAnyProject: boolean
  /** La página trajo tantos repuestos como el tope de filas de la API: puede faltar alguno. */
  itemsTruncated: boolean
}

/** Resultado de mover repuestos por lote (la action). */
export interface MoveItemsResult {
  /** Falla de la llamada entera (sin permiso, datos inválidos): ningún ítem se movió. */
  error?: string
  outcomes?: MoveOutcome[]
}

/** Resultado de crear un proyecto. */
export interface CreateProjectResult {
  ok?: boolean
  error?: string
  id?: string
}

// ── Detalle de un proyecto (`/repuestos/proyectos/[id]`, B4b) ───────────────

/** Una opción de un selector de la hoja. */
export interface SelectOption {
  value: string
  label: string
}

/** Las opciones de cada selector: catálogos propios, puertos y empresas por propósito. */
export type ItemOptions = Record<ItemOptionsSource, SelectOption[]>

/**
 * Un repuesto del proyecto, con el valor **crudo** de cada campo (el id de la
 * opción en los selectores): es lo que se edita. El nombre que se dibuja sale de
 * `ProjectDetail.options`.
 */
export interface ProjectItem {
  id: string
  stateId: string
  /** Cuándo pasó a stock (B8), o `null` si no es un sobrante. */
  surplusAt: string | null
  /** Por qué es un sobrante (obligatoria mientras esté en stock). */
  surplusNote: string | null
  values: Record<ItemFieldKey, ItemFieldValue>
  /**
   * El transporte (T2, §5.4 de `docs/flujos-por-origen.md`): `follows = 'vehicle'` =
   * viaja con el vehículo de su proyecto. En ese caso las seis columnas de
   * `INHERITED_TRANSPORT_FIELDS` de `values` ya traen el transporte **efectivo** (el del
   * vehículo) y la pantalla las muestra de sólo lectura; `source` dice de dónde salen
   * (`missing` = no hay de dónde leer: vínculo purgado, vehículo en la papelera o sin
   * transporte cargado).
   */
  transport: { follows: 'own' | 'vehicle'; source: TransportSource }
  createdAt: string
  createdBy: string | null
}

/** Una transición permitida entre fases (para ofrecer sólo destinos alcanzables). */
export interface PartTransition {
  fromStateId: string
  toStateId: string
}

export interface ProjectDetail {
  id: string
  /** `loose_sale` = una venta suelta (B8): sin vehículo, sin llegada. */
  kind: ProjectKind
  vehicle: VehicleDisplay
  /** El vehículo vinculado, esté o no legible (para «Actualizar datos»). */
  vehicleId: string | null
  /** La unidad China vinculada (C6): excluyente con `vehicleId`. Siempre legible para quien lee el proyecto. */
  chinaUnitId: string | null
  /** Quien mira puede abrir la ficha de esa unidad (`china.unit.read`): sin la clave la cabecera no enlaza. */
  canOpenChinaUnit: boolean
  /** La foto copiada al proyecto (puede estar vieja), para avisar cuando difiere del vehículo vivo. */
  snapshot: { label: string; vin: string | null }
  clientName: string
  clientPhone: string | null
  notes: string | null
  closedAt: string | null
  /** El lead vinculado **si quien mira lo ve** (por la RLS de leads). */
  lead: { id: string; name: string } | null
  /** El proyecto tiene un lead vinculado, lo vea quien mira o no. */
  hasLinkedLead: boolean
  /** La llegada del vehículo (B5, §8): la regla es de la base. `null` si no volvió fila. */
  arrival: VehicleArrival | null
  items: ProjectItem[]
  states: PedidoState[]
  transitions: PartTransition[]
  options: ItemOptions
  /** Los archivos vivos de **los repuestos de este proyecto** (B6, acotados por el proyecto). */
  documents: PartDocument[]
  /** Los requisitos de documento de todas las fases (la configuración es chica y abierta). */
  documentRequirements: DocumentRequirement[]
  /** Los datos que cada fase pide como bloqueantes (H2), por fase: `{ [stateId]: ['item.carrier', …] }`. */
  blockingFieldKeysByState: Record<string, string[]>
  /**
   * El contenedor del vehículo (o de la unidad China) del proyecto, o `null` si no tiene o el
   * proyecto no tiene vehículo del sistema (H9). Es el que vería un repuesto al pasar a «Viaja con
   * el vehículo»: con la marca de su fase apagada, la pantalla lo compara con el propio para saber
   * si el cambio se rechazaría.
   */
  vehicleContainer: string | null
  /**
   * Los repuestos de este proyecto que están FUERA DE REGLA (H3): parados en una fase sin cumplir lo
   * que ésta pide de forma bloqueante, con lo que les falta. `{ [itemId]: … }`; uno que cumple no
   * tiene entrada. Lo calcula la base con el evaluador de `change_part_item_state`.
   */
  outOfRuleByItem?: Record<string, EntityOutOfRule>
  /** Las esperas de las fases al vehículo de ESTE proyecto (E2): vacío si no aplican. */
  waits: ProjectWait[]
  /** Los tipos de documento activos, para elegir al subir. */
  documentTypes: DocumentTypeOption[]
  /** La API devolvió tantos repuestos como su tope: puede faltar alguno. */
  itemsTruncated: boolean
}

/** Lo que el drawer muestra de un repuesto además de sus campos. */
export interface ItemTimeline {
  /** De qué repuesto es: el drawer abre antes de que llegue y no debe mostrar la de otro. */
  itemId: string
  entries: TimelineEntry[]
  /** Quien mira, para saber qué notas puede borrar. */
  currentUserId: string
}

/** Resultado de una action que cambia un repuesto. */
export interface ItemActionResult {
  ok?: boolean
  error?: string
  /** `PT409`: otra persona lo movió antes (se reconoce por el código, no por el texto). */
  conflict?: boolean
  /** El id del repuesto creado (`createPartItem`). */
  id?: string
}

// ── Compras y pagos (B7) ────────────────────────────────────────────────────
// Son COSTOS: nada de esto se lee sin `parts.cost.read` (RLS de las dos tablas y
// de `part_projects_margin`). Las queries que lo traen ni siquiera se llaman sin
// la clave, y las páginas hacen `notFound()`.

/**
 * Una compra, con el valor **crudo** de cada campo (el id de la opción en los
 * selectores): es lo que se edita. Lo que se dibuja sale de `options`.
 */
export interface PurchaseRow {
  id: string
  projectId: string
  values: Record<PurchaseFieldKey, ItemFieldValue>
}

/** Un pago del cliente, con el valor crudo de cada campo. */
export interface PaymentRow {
  id: string
  projectId: string
  values: Record<PaymentFieldKey, ItemFieldValue>
}

/** Lo que la sección «Compras y pagos» de un proyecto necesita. */
export interface ProjectCosts {
  purchases: PurchaseRow[]
  payments: PaymentRow[]
  /** El margen del proyecto, **una fila por moneda** (`part_projects_margin`). */
  margin: MarginRow[]
  /** Las empresas que se pueden elegir como proveedor (más las que una compra ya usa). */
  supplierOptions: SelectOption[]
  /** El tipo de cambio de la app, o `null` si no hay: sin él no se convierte nada. */
  exchangeRate: PartsExchangeRate | null
  /** La API devolvió tantas filas como su tope: puede faltar alguna. */
  truncated: boolean
}

/** El bloque de un vehículo en `/repuestos/compras`: sus compras y sus opciones. */
export interface CompraGroup {
  projectId: string
  closed: boolean
  vehicle: VehicleDisplay
  clientName: string
  purchases: PurchaseRow[]
  /** Los repuestos del proyecto, para ligar una compra a uno. */
  itemOptions: SelectOption[]
}

export interface ComprasData {
  groups: CompraGroup[]
  /** Vehículos con al menos una compra: el total de la paginación. */
  total: number
  page: number
  pageSize: number
  supplierOptions: SelectOption[]
  exchangeRate: PartsExchangeRate | null
  /** La página trajo tantas compras como el tope de filas de la API: puede faltar alguna. */
  truncated: boolean
}

// ── Stock (`/repuestos/stock`, B8) ──────────────────────────────────────────

/** Un sobrante (un repuesto con `surplus_at`), con el proyecto del que sale. */
export interface StockRow {
  itemId: string
  description: string
  /** Cuándo pasó a stock. */
  surplusAt: string
  /** Por qué es un sobrante. */
  surplusNote: string
  stateName: string
  stateColor: string
  price: number | null
  priceCurrency: PartCurrency
  /** El proyecto del que sale (el que se manda como «proyecto que se veía»). */
  projectId: string
  projectKind: ProjectKind
  /** «Venta suelta», o la etiqueta del vehículo del proyecto. */
  projectLabel: string
  clientName: string
  projectClosed: boolean
  /**
   * Lo que costaron las compras ligadas a este repuesto, por moneda (viajan con él
   * al moverlo). **`null` sin `parts.cost.read`: la pantalla no muestra costos y
   * ni siquiera se piden.**
   */
  linkedCost: MoneyByCurrency | null
}

export interface StockData {
  rows: StockRow[]
  /** Sobrantes en total: el total de la paginación. */
  total: number
  page: number
  pageSize: number
  /** Cuántos se cargan con costo: sin la clave, ninguno. */
  costsShown: boolean
  /** La API devolvió tantas filas como su tope: puede faltar alguna. */
  costsTruncated: boolean
}

/** Un proyecto elegible como destino de un sobrante. */
export interface ProjectChoice {
  id: string
  kind: ProjectKind
  /** «Venta suelta», o la etiqueta del vehículo. */
  label: string
  clientName: string
}

export interface MoveStockResult {
  ok?: boolean
  error?: string
  /** `PT409`: otra persona lo movió antes (se reconoce por el código, no por el texto). */
  conflict?: boolean
  /** El proyecto al que fue el repuesto. */
  projectId?: string
  createdProject?: boolean
  /** Cuántas compras viajaron con él; `null` sin `parts.cost.read` (la base no lo cuenta). */
  purchasesMoved?: number | null
}

// ── Contenedores (`/repuestos/contenedores`, B8) ────────────────────────────

/** Un repuesto de un contenedor: lo que hace falta para decidir si llegó. */
export interface ContainerItemRow {
  id: string
  description: string
  stateId: string
  stateName: string
  stateColor: string
  projectId: string
  projectKind: ProjectKind
  projectLabel: string
  clientName: string
  eta: string | null
  departedAt: string | null
  surplus: boolean
}

/** Un contenedor de la hoja de llegada marítima, con sus repuestos. */
export interface ContainerGroup {
  /** El número como se muestra. */
  container: string
  firstDeparted: string | null
  lastDeparted: string | null
  firstEta: string | null
  lastEta: string | null
  items: ContainerItemRow[]
}

export interface ContainersData {
  groups: ContainerGroup[]
  /** Contenedores que cumplen los filtros: el total de la paginación. */
  total: number
  page: number
  pageSize: number
  states: PedidoState[]
  /**
   * Lo que el grafo del flujo (`part_state_transitions`) deja hacer desde las fases en las que están
   * los repuestos de la página: acotado a ellas. «Marcar llegó» ofrece sólo esos destinos.
   */
  transitions: PartTransition[]
  /** La página trajo tantos repuestos como el tope de filas de la API: puede faltar alguno. */
  itemsTruncated: boolean
}

/** Qué pasó al confirmar la llegada de un contenedor, repuesto por repuesto. */
export interface ConfirmArrivalResult {
  /** Falla de la llamada entera (sin permiso, datos inválidos): nada se movió. */
  error?: string
  outcomes?: MoveOutcome[]
  /** Los repuestos que quedaron donde estaban y su nota: ok o el motivo. */
  noteResults?: { itemId: string; ok: boolean; error?: string }[]
}

// ── Cotizaciones (`/cotizaciones-repuestos`, B10b) ──────────────────────────
// Llevan COSTOS (costo, logística, caja): se leen con `parts.quote.write` o
// `parts.cost.read`, con ninguna otra clave (RLS de las dos tablas).

export type QuoteStatus = 'draft' | 'accepted' | 'cancelled'

/** El proyecto de una cotización, con el encabezado de la planilla. */
export interface QuoteProjectContext {
  id: string
  kind: ProjectKind
  closed: boolean
  /** El vehículo tal como lo muestran las demás pantallas (vivo, foto o externo). */
  vehicle: VehicleDisplay
  /** Año, marca, modelo y versión; vacíos si el vehículo no se puede leer. */
  header: QuoteVehicleHeader
  clientName: string
}

/** Una cotización guardada, con su foto y sus líneas. */
export interface PartQuoteView {
  id: string
  projectId: string
  currency: PartCurrency
  status: QuoteStatus
  createdAt: string
  acceptedAt: string | null
  /** La bodega de EEUU de origen (una empresa de Contactos); `null` = sin elegir. */
  warehouseId: string | null
  /** La foto de la configuración: lo único con lo que se calcula. */
  snapshot: QuoteSnapshot
  lines: DraftLine[]
  /** Los repuestos que creó al aceptarse (en el orden de las líneas); vacío en un borrador. */
  itemIds: string[]
}

/** Una cotización en la lista del proyecto: estado y total por bloque. */
export interface QuoteSummary {
  id: string
  status: QuoteStatus
  currency: PartCurrency
  createdAt: string
  createdByName: string | null
  importLines: number
  localLines: number
  importTotal: number
  localTotal: number
  /** Líneas sin total todavía (les falta un monto). */
  incomplete: number
}

export interface ProjectQuotes {
  quotes: QuoteSummary[]
  /** La API devolvió tantas líneas como su tope: algún total puede estar incompleto. */
  truncated: boolean
}

/** La configuración vigente para armar una cotización nueva, una foto por moneda. */
export interface QuoteConfigForNew {
  /** ¿Hay una versión de factores y recargo? Sin ella: «Falta configurar el cotizador de repuestos». */
  configured: boolean
  /** Una moneda sin foto no tiene nada cargado: «Falta configurar en BOB». */
  snapshots: Partial<Record<PartCurrency, QuoteSnapshot>>
}

/** Las bodegas que se pueden elegir como origen de una cotización. */
export interface QuoteWarehouseOptions {
  options: SelectOption[]
  /** `false` = ninguna categoría activa es «Bodega EEUU»: caen todas las compartidas y se avisa. */
  hasMarkedCategory: boolean
}

/** Resultado de las actions de cotizaciones. */
export interface QuoteActionResult {
  ok?: boolean
  error?: string
  /** `PT409`: la cotización ya fue aceptada (se reconoce por el código, no por el texto). */
  conflict?: boolean
  /** La cotización creada. */
  id?: string
  /** Al guardar las líneas de un borrador: el id de cada línea, en el orden en que se mandaron. */
  lineIds?: string[]
  /** Al aceptar: el proyecto y los repuestos que nacieron. */
  projectId?: string
  itemIds?: string[]
}
