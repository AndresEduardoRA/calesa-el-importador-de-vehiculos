export interface LogisticsPermissions {
  canWriteDocuments: boolean
  canWriteExpenses: boolean
  canWriteShipments: boolean
  /** Declaraciones aduaneras (DUI). Todavía sin UI — el modelo de datos se
   *  creó en 20260801120003 y la pantalla es una fase aparte. */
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

export type ShipmentStatus = 'planned' | 'in_transit' | 'arrived' | 'closed'

/** Vehículo activo consolidado en un embarque. */
export interface ShipmentVehicleRow {
  /** id de la fila `shipment_vehicles` (para quitarlo). */
  shipmentVehicleId: string
  vehicleId: string
  lot: string
  name: string
  currentStateId: string | null
  currentStateName: string | null
}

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
  vehicles: ShipmentVehicleRow[]
}

/** Puertos para el form de alta/edición (solo se cargan si canWriteShipments). */
export interface ShipmentFormCatalogs {
  ports: { id: string; name: string }[]
}

/** Resultado del preview de un cambio de estado en lote, por vehículo. */
export interface ShipmentTransitionPreviewRow {
  vehicleId: string
  lot: string
  name: string
  currentStateName: string | null
  blocked: boolean
  reason: string | null
}

/** Resultado real de aplicar el cambio de estado en lote, por vehículo. */
export interface ShipmentTransitionResultRow {
  vehicleId: string
  lot: string
  name: string
  ok: boolean
  error: string | null
}
