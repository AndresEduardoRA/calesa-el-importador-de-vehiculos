import type { PartsCatalogKey } from './lib/parts-catalogs'
import type { MoveOutcome } from './lib/batch-move'
import type { VehicleDisplay } from './lib/vehicle-display'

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
}

// ── Pedidos (`/repuestos`, B4a) ─────────────────────────────────────────────

/**
 * Un repuesto (una fila de la hoja), ya con los nombres resueltos: los
 * componentes no reciben ids de catálogo ni de empresa, sólo lo que se dibuja.
 * Ningún costo (`part_items` no tiene ninguno: `price` es el precio al cliente).
 */
export interface PedidoItemRow {
  id: string
  description: string
  typeName: string | null
  conditionName: string | null
  quantity: number
  price: number | null
  stateId: string
  stateName: string
  stateColor: string
  orderedAt: string | null
  supplier: string | null
  usWarehouse: string | null
  courier: string | null
  tracking: string | null
  mode: string | null
  carrier: string | null
  originPort: string | null
  destinationPort: string | null
  container: string | null
  originCountry: string | null
  departedAt: string | null
  eta: string | null
  workshop: string | null
  workshopArrivedAt: string | null
  apExpiresAt: string | null
  originOrder: string | null
  notes: string | null
}

/** El bloque de un vehículo: su fila separadora y sus repuestos. */
export interface PedidoGroup {
  projectId: string
  vehicle: VehicleDisplay
  clientName: string
  clientPhone: string | null
  items: PedidoItemRow[]
}

/** Una fase de repuestos, para mostrar y para elegir destino del lote. */
export interface PedidoState {
  id: string
  name: string
  color: string
  isActive: boolean
  isFinal: boolean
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
