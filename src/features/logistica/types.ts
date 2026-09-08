import type { DeclarationTaxStatus } from './lib/tax-payment'

export interface LogisticsPermissions {
  canWriteDocuments: boolean
  canWriteExpenses: boolean
  canWriteShipments: boolean
  /** Declaraciones aduaneras (DUI): alta/edición, asignar/quitar vehículos,
   *  operaciones masivas. */
  canWriteCustoms: boolean
  canWriteCatalog: boolean
  canReadMargin: boolean
  canConfigStates: boolean
}

/** Vehículo tal como lo necesita una columna del tablero de operaciones. */
export interface BoardVehicle {
  id: string
  lot: string
  name: string
  vin: string | null
  currentStateId: string
  /** Desde la última entrada a `currentStateId` en vehicle_state_history, o
   *  desde `created_at` si nunca pasó por `change_vehicle_state()` (estado
   *  inicial asignado directo al crear el vehículo). */
  daysInState: number
  /** vehicle_documents con status = 'uploaded', esperando revisión. */
  pendingDocsCount: number
  /** Asesor "owner" (lead_advisors.access_type = 'owner', no revocado) del
   *  lead vinculado, si el vehículo tiene uno. null si no aporta señal. */
  advisorName: string | null
}

export type ActionResult = { ok?: boolean; error?: string }

// ── Compartido por embarques y nacionalización ──────────────────────────────
//
// Ambas son "superficies de operación masiva, no dueñas de datos" (mismo
// principio, ver README): un grupo N:M de vehículos con soft-removal sobre el
// que se hacen las mismas tres operaciones (prorratear/asignar un gasto,
// subir un documento común, cambiar de fase en lote). Estos tipos y los
// componentes de `components/shared/` son la parte genuinamente idéntica; lo
// que difiere entre las dos (campos propios, moneda del prorrateo, reglas de
// cuándo se puede tocar la composición) se queda en cada feature.

/** Vehículo activo consolidado en una entidad de operación masiva (embarque o
 *  declaración aduanera). Forma común consumida por `components/shared/`
 *  (`EntityVehiclesPanel`, `BulkStateChangeModal`, `CommonDocumentModal`). */
export interface EntityVehicleRow {
  /** id de la fila puente (`shipment_vehicles.id` / `customs_declaration_vehicles.id`). */
  entityVehicleId: string
  vehicleId: string
  lot: string
  name: string
  currentStateId: string | null
  currentStateName: string | null
  /** `vehicle_states.color` de la fase actual, para el punto de color de la
   *  tabla. Es un relleno, no texto: no lleva token `-ink`. */
  currentStateColor: string | null
}

/** Insumo mínimo para previsualizar un cambio de estado en lote. */
export interface BulkTransitionVehicleInput {
  id: string
  lot: string
  name: string
  currentStateId: string | null
  currentStateName: string | null
}

/** Insumo para aplicar el cambio de estado en lote (solo los ya elegibles). */
export interface BulkTransitionApplyInput {
  id: string
  lot: string
  name: string
  /** La fase que vio el preview. El apply la reverifica contra la BD antes de
   *  llamar al RPC: `change_vehicle_state()` no tiene token de concurrencia
   *  optimista, así que sin esto dos pestañas pueden moverlo **hacia atrás**
   *  en silencio cuando la arista inversa existe en el grafo. */
  fromStateId: string | null
}

/** Resultado del preview de un cambio de estado en lote, por vehículo. */
export interface BulkTransitionPreviewRow {
  vehicleId: string
  lot: string
  name: string
  currentStateName: string | null
  /** La fase en la que el preview vio al vehículo, **releída de la BD**, no la
   *  que mandó el cliente. Viaja hasta el apply para detectar que otra pestaña
   *  lo movió en el medio; ver `applyShipmentTransition`. */
  fromStateId: string | null
  blocked: boolean
  reason: string | null
}

/** Resultado real de aplicar el cambio de estado en lote, por vehículo. */
export interface BulkTransitionResultRow {
  vehicleId: string
  lot: string
  name: string
  ok: boolean
  error: string | null
}

// ── Embarques ────────────────────────────────────────────────────────────

export type ShipmentStatus = 'planned' | 'in_transit' | 'arrived' | 'closed'

export interface ShipmentListItem {
  id: string
  reference: string | null
  status: ShipmentStatus
  carrierName: string | null
  originPortName: string | null
  destinationPortName: string | null
  eta: string | null
  vehicleCount: number
}

export interface ShipmentDetail {
  id: string
  reference: string | null
  carrierCompanyId: string | null
  originPortId: string | null
  destinationPortId: string | null
  /** Los tres nombres resueltos. El drawer los sacaba del `ShipmentListItem`
   *  porque siempre se abría desde la lista; la página no tiene esa lista
   *  detrás, así que el detalle los trae. */
  carrierName: string | null
  originPortName: string | null
  destinationPortName: string | null
  status: ShipmentStatus
  departureAt: string | null
  eta: string | null
  arrivedAt: string | null
  notes: string | null
  vehicles: EntityVehicleRow[]
}

/** Puertos para el form de alta/edición (solo se cargan si canWriteShipments). */
export interface ShipmentFormCatalogs {
  ports: { id: string; name: string }[]
}

// ── Nacionalización (declaraciones aduaneras) ───────────────────────────────

export type AforoChannel = 'green' | 'yellow' | 'red'

export interface CustomsDeclarationListItem {
  id: string
  duiNumber: string | null
  aforoChannel: AforoChannel | null
  acceptedAt: string | null
  taxDueDate: string | null
  brokerName: string | null
  customsWarehouse: string | null
  /** Vehículos activos **visibles para el caller**. Sale del mismo
   *  `active_vehicles` que alimenta `tax`, así que la columna «Vehículos» y el
   *  denominador de «2 de 3 pagados» no pueden discrepar entre sí (§E.3). */
  vehicleCount: number
  /** Estado de pago de tributos, derivado en SQL. Ver `lib/tax-payment.ts`. */
  tax: DeclarationTaxStatus
}

/** Una página de declaraciones + el total del filtro, para el subtítulo y el
 *  «Ver 20 más». */
export interface CustomsDeclarationsPage {
  items: CustomsDeclarationListItem[]
  total: number
  /** Vencidas y todavía sin pagar, en TODO el alcance (no en la página). */
  overdue: number | null
}

export interface CustomsDeclarationDetail {
  id: string
  duiNumber: string | null
  aforoChannel: AforoChannel | null
  acceptedAt: string | null
  taxDueDate: string | null
  brokerCompanyId: string | null
  /** Resuelto por el detalle desde G8. El drawer lo sacaba del
   *  `CustomsDeclarationListItem` porque siempre se abría desde la lista; la
   *  página no tiene esa lista detrás. Mismo motivo que los tres nombres de
   *  `ShipmentDetail`. */
  brokerName: string | null
  customsWarehouse: string | null
  notes: string | null
  vehicles: EntityVehicleRow[]
}

// ── Explorador de archivos (`/logistica/archivos`) ──────────────────────────

/**
 * Un archivo del ciclo logístico, tal como lo consume el explorador.
 *
 * Deliberadamente **sin `storage_path` ni URL**: la policy del bucket
 * (`vehicle_files_select_auth`) es `bucket_id = 'vehicle-files'` a secas, así
 * que cualquier autenticado que conozca un path puede firmarlo. El único
 * recorte por vehículo lo hace la RLS de `vehicle_documents`, de donde sale el
 * path — por eso el path no viaja al browser y la firma se pide por
 * `id` a `/api/logistica/file-url`.
 *
 * Vive acá y no junto a su query porque lo comparten el Server Component que
 * lo produce, los componentes de cliente que lo pintan y el client query que
 * firma: un componente de cliente no puede importar de un módulo `server-only`.
 */
export interface LogisticsFileRow {
  /** `vehicle_documents.id` — la llave con la que se pide la URL firmada. */
  id: string
  documentTypeId: string
  documentTypeName: string
  /** `uploaded` | `approved` | `rejected` (nunca `pending`: no tiene archivo). */
  status: string
  filename: string | null
  mimeType: string | null
  sizeBytes: number | null
  createdAt: string
  /** Solo en la hoja por tipo, donde la grilla cruza vehículos. */
  vehicle: { id: string; lot: string; name: string } | null
}

/** URL firmada de un archivo, con su caducidad ya resuelta por el servidor. */
export interface SignedLogisticsFile {
  url: string
  /** Epoch en ms. Lo calcula el servidor (`Date.now() + TTL`); no se parsea el
   *  token de la URL. */
  expiresAt: number
  filename: string | null
  mimeType: string | null
}
