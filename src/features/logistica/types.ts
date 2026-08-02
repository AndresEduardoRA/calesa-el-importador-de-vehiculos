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
}

/** Resultado del preview de un cambio de estado en lote, por vehículo. */
export interface BulkTransitionPreviewRow {
  vehicleId: string
  lot: string
  name: string
  currentStateName: string | null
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
  vehicleCount: number
}

export interface CustomsDeclarationDetail {
  id: string
  duiNumber: string | null
  aforoChannel: AforoChannel | null
  acceptedAt: string | null
  taxDueDate: string | null
  brokerCompanyId: string | null
  customsWarehouse: string | null
  notes: string | null
  vehicles: EntityVehicleRow[]
}
