'use client'

import { Package, Receipt, Truck } from 'lucide-react'
import { fetchActiveShipmentVehicleIds } from '../../queries/shipment-vehicles.client'
import type {
  ActionResult,
  EntityVehicleRow,
  ShipmentDetail,
} from '../../types'
import { EntityVehiclesPanel } from '../shared'

export function VehiculosTab({
  shipment,
  canWrite,
  onAddVehicle,
  onRemoveVehicle,
  onOpenProrate,
  onOpenCommonDocument,
  onOpenBulkStateChange,
}: {
  shipment: ShipmentDetail
  canWrite: boolean
  onAddVehicle: (vehicleId: string) => Promise<ActionResult>
  onRemoveVehicle: (entityVehicleId: string) => Promise<ActionResult>
  onOpenProrate: () => void
  onOpenCommonDocument: () => void
  onOpenBulkStateChange: () => void
}) {
  const canManageVehicles = canWrite && shipment.status === 'planned'

  return (
    <EntityVehiclesPanel
      vehicles={shipment.vehicles}
      canWrite={canWrite}
      canManageVehicles={canManageVehicles}
      onAddVehicle={onAddVehicle}
      onRemoveVehicle={onRemoveVehicle}
      fetchExcludedIds={fetchActiveShipmentVehicleIds}
      emptyMessage="Sin vehículos consolidados todavía."
      confirmRemoveMessage={(row: EntityVehicleRow) =>
        `¿Quitar ${row.name} (lote ${row.lot}) del embarque?`
      }
      addedToast="Vehículo agregado al embarque"
      removedToast="Vehículo quitado del embarque"
      excludeHint="Los vehículos ya asignados a otro embarque activo no se pueden
        volver a elegir; si igual se intenta, el servidor lo rechaza."
      toolbar={
        <>
          <button onClick={onOpenProrate} className="btn btn-ghost btn-sm">
            <Receipt size={14} /> Prorratear flete
          </button>
          <button
            onClick={onOpenCommonDocument}
            className="btn btn-ghost btn-sm"
          >
            <Package size={14} /> Documento común
          </button>
          <button
            onClick={onOpenBulkStateChange}
            className="btn btn-ghost btn-sm"
          >
            <Truck size={14} /> Cambiar fase
          </button>
        </>
      }
    />
  )
}
