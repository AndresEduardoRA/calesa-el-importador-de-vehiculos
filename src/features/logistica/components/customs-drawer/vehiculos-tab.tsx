'use client'

import { Package, Receipt, Truck } from 'lucide-react'
import { fetchActiveCustomsVehicleIds } from '../../queries/customs-vehicles.client'
import type {
  ActionResult,
  CustomsDeclarationDetail,
  EntityVehicleRow,
} from '../../types'
import { EntityVehiclesPanel } from '../shared'

export function VehiculosTab({
  declaration,
  canWrite,
  onAddVehicle,
  onRemoveVehicle,
  onOpenAllocate,
  onOpenCommonDocument,
  onOpenBulkStateChange,
}: {
  declaration: CustomsDeclarationDetail
  canWrite: boolean
  onAddVehicle: (vehicleId: string) => Promise<ActionResult>
  onRemoveVehicle: (entityVehicleId: string) => Promise<ActionResult>
  onOpenAllocate: () => void
  onOpenCommonDocument: () => void
  onOpenBulkStateChange: () => void
}) {
  // Solo se puede tocar la composición de vehículos mientras la Aduana no
  // asignó canal de aforo — ver el comentario en
  // `addVehicleToCustomsDeclaration` (el mismo hito rige acá y en el
  // servidor, esto es solo para no ofrecer un control que el server igual
  // rechazaría).
  const canManageVehicles = canWrite && declaration.aforoChannel == null

  return (
    <EntityVehiclesPanel
      vehicles={declaration.vehicles}
      canWrite={canWrite}
      canManageVehicles={canManageVehicles}
      onAddVehicle={onAddVehicle}
      onRemoveVehicle={onRemoveVehicle}
      fetchExcludedIds={fetchActiveCustomsVehicleIds}
      emptyMessage="Sin vehículos amparados todavía."
      confirmRemoveMessage={(row: EntityVehicleRow) =>
        `¿Quitar ${row.name} (lote ${row.lot}) de la declaración?`
      }
      addedToast="Vehículo agregado a la declaración"
      removedToast="Vehículo quitado de la declaración"
      excludeHint="Los vehículos ya asignados a otra declaración activa no se pueden
        volver a elegir; si igual se intenta, el servidor lo rechaza."
      toolbar={
        <>
          <button onClick={onOpenAllocate} className="btn btn-ghost btn-sm">
            <Receipt size={14} /> Cargar tributos
          </button>
          <button
            onClick={onOpenCommonDocument}
            className="btn btn-ghost btn-sm"
          >
            <Package size={14} /> Documento común (DUI)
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
