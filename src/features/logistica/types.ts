import type { DeclarationTaxStatus } from './lib/tax-payment'

export interface LogisticsPermissions {
  canWriteDocuments: boolean
  canWriteExpenses: boolean
  /** Declaraciones aduaneras (DUI): alta/edición, asignar/quitar vehículos,
   *  operaciones masivas. */
  canWriteCustoms: boolean
  canWriteCatalog: boolean
  canReadMargin: boolean
  canConfigStates: boolean
  /** Editar la tarjeta «Transporte» (`vehicle_transport`): naviera, puertos,
   *  contenedor, booking, fechas. Sin ella la tarjeta es de solo lectura. */
  canWriteTransport: boolean
  /** Editar la tarjeta «Chapería» (`vehicle_bodywork`, por `set_vehicle_bodywork`): presupuesto,
   *  moneda, chapista y notas. No registra pagos. */
  canWriteBodywork: boolean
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
  /** id de la fila puente (`customs_declaration_vehicles.id`); en un embarque, que no tiene
   *  fila puente (es un grupo por referencia), el id del vehículo. */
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
   *  lo movió en el medio; ver `concurrencyConflict` en `queries/bulk-transition`. */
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

// ── Embarques (grupos por referencia sobre `vehicle_transport`) ───────────
//
// Un embarque NO es una fila propia: es el grupo de vehículos USA con la misma
// referencia de embarque (`vehicle_transport.booking_reference`, sin distinguir
// mayúsculas ni espacios). Paso de Embarques de `docs/DECISIONES.md` › «Flujos por origen»
// (H4–H7). `shipments` y `shipment_vehicles` quedaron congeladas.

/** El transporte de UN vehículo del grupo, con los nombres resueltos. */
export interface ShipmentGroupTransport {
  carrierId: string | null
  carrierName: string | null
  originPortId: string | null
  originPortName: string | null
  destinationPortId: string | null
  destinationPortName: string | null
  departedAt: string | null
  eta: string | null
}

/** Un vehículo del grupo: la fila de la tabla más lo que el grupo necesita. */
export interface ShipmentGroupVehicle extends EntityVehicleRow {
  /** El contenedor es de cada vehículo: se ve por fila, no se edita por grupo. */
  containerNumber: string | null
  /** Fase final = terminado: no cuenta para editar el transporte ni para «Marcar llegó». */
  isFinal: boolean
  transport: ShipmentGroupTransport
}

/** Un vehículo en curso del grupo que está en una fase sin «Se puede asignar contenedor» (H9). */
export interface ShipmentGroupLockedVehicle {
  id: string
  name: string
  lot: string
  phaseName: string
}

/**
 * Un vehículo en curso del grupo que quien mira ve (la lectura de `vehicle_transport` se lo deja leer,
 * p. ej. por `parts.project.read`) pero está FUERA de su alcance de logística: editar el transporte
 * del embarque entero lo tocaría y la base lo rechaza (`set_vehicle_shipment_transport`, 42501).
 */
export interface ShipmentGroupOutOfScopeVehicle {
  id: string
  name: string
  lot: string
}

/** Una tarjeta de la hoja de embarques. */
export interface ShipmentGroupSummary {
  /** La referencia tal como se escribe (recortada). */
  reference: string
  /** Vehículos en las fases que se miran. */
  vehicleCount: number
  firstDeparted: string | null
  lastDeparted: string | null
  firstEta: string | null
  lastEta: string | null
  /** Vehículos en curso: los que una edición del transporte escribe. */
  editableCount: number
  /** Las navieras y los puertos distintos de los vehículos que se ven. */
  carrierNames: string[]
  originPortNames: string[]
  destinationPortNames: string[]
}

export interface ShipmentGroupsData {
  groups: ShipmentGroupSummary[]
  total: number
  page: number
  pageSize: number
  states: VehicleStateOption[]
  /** La segunda lectura llegó al techo de filas: hay vehículos que no se muestran. */
  truncated: boolean
}

/** Una fase, como la necesitan la hoja y el detalle de un embarque. */
export interface VehicleStateOption {
  id: string
  name: string
  color: string | null
  isActive: boolean
  isFinal: boolean
}

export interface ShipmentGroupDetail {
  reference: string
  /** Todos los vehículos que la persona ve con esa referencia, de cualquier fase. */
  vehicles: ShipmentGroupVehicle[]
  editableCount: number
  /** La clave del `PT409` de `set_vehicle_shipment_transport` (el mayor `updated_at` en curso). */
  lastUpdatedAt: string | null
  lockedVehicles: ShipmentGroupLockedVehicle[]
  /**
   * Los vehículos en curso que se ven y no están al alcance de quien mira: traban «Editar transporte»
   * del grupo entero. Vacío (u ausente) si ve todo lo de logística o si todos los que ve son suyos.
   */
  outOfScopeVehicles?: ShipmentGroupOutOfScopeVehicle[]
}

export type SaveShipmentGroupTransportResult =
  { ok: true; written: number } | { error: string; conflict?: boolean }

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
   *  denominador de «2 de 3 pagados» no pueden discrepar entre sí. */
  vehicleCount: number
  /** Estado de pago de tributos, derivado en SQL. Ver `lib/tax-payment.ts`. */
  tax: DeclarationTaxStatus
  /**
   * En qué apartado de la hoja va (H8, `customs_declaration_list`): `en_fase` = algún vehículo
   * en curso en una fase con «Se puede meter o sacar de una declaración» encendido; `otra` = lo
   * demás que sigue en curso (o sin vehículos); `terminada` = todos sus vehículos terminados.
   */
  group: CustomsListGroup
}

export type CustomsListGroup = 'en_fase' | 'otra' | 'terminada'

/** Una página de declaraciones + el total del filtro, para el subtítulo y el
 *  «Ver 20 más». */
export interface CustomsDeclarationsPage {
  items: CustomsDeclarationListItem[]
  total: number
  /** Cuántas terminadas hay con los mismos filtros, se muestren o no (`?terminadas=1`). */
  finished: number
  /** Vencidas y todavía sin pagar, en TODO el alcance (no en la página). */
  overdue: number | null
}

export interface CustomsDeclarationDetail {
  id: string
  duiNumber: string | null
  aforoChannel: AforoChannel | null
  createdAt: string
  acceptedAt: string | null
  taxDueDate: string | null
  brokerCompanyId: string | null
  /** Resuelto por el detalle desde G8. El drawer lo sacaba del
   *  `CustomsDeclarationListItem` porque siempre se abría desde la lista; la
   *  página no tiene esa lista detrás. */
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
