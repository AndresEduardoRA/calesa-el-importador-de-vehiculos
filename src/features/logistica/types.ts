export interface LogisticsPermissions {
  canWriteDocuments: boolean
  canWriteExpenses: boolean
  canWriteShipments: boolean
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
