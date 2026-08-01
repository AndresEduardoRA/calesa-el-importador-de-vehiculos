'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2, Package, Receipt, Trash2, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import { fetchActiveShipmentVehicleIds } from '../../queries/shipment-vehicles.client'
import type {
  ActionResult,
  ShipmentDetail,
  ShipmentVehicleRow,
} from '../../types'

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
  onRemoveVehicle: (shipmentVehicleId: string) => Promise<ActionResult>
  onOpenProrate: () => void
  onOpenCommonDocument: () => void
  onOpenBulkStateChange: () => void
}) {
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [picked, setPicked] = useState<VehiclePick>(null)
  const [adding, setAdding] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  const canManageVehicles = canWrite && shipment.status === 'planned'

  useEffect(() => {
    if (!canManageVehicles) {
      return
    }
    fetchActiveShipmentVehicleIds().then(setExcluded)
  }, [canManageVehicles, shipment.vehicles.length])

  async function handleAdd(v: VehiclePick) {
    if (!v) {
      return
    }
    setAdding(true)
    const res = await onAddVehicle(v.id)
    setAdding(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setPicked(null)
    toast.success('Vehículo agregado al embarque')
  }

  async function handleRemove(row: ShipmentVehicleRow) {
    if (
      !(await confirm(`¿Quitar ${row.name} (lote ${row.lot}) del embarque?`))
    ) {
      return
    }
    setRemovingId(row.shipmentVehicleId)
    const res = await onRemoveVehicle(row.shipmentVehicleId)
    setRemovingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Vehículo quitado del embarque')
  }

  return (
    <div className="space-y-4">
      {dialog}

      {canWrite && (
        <div className="flex flex-wrap gap-2 border-b border-(--color-line) pb-3">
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
        </div>
      )}

      {shipment.vehicles.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin vehículos consolidados todavía.
        </p>
      ) : (
        <ul className="divide-y divide-(--color-line)">
          {shipment.vehicles.map((row) => (
            <li
              key={row.shipmentVehicleId}
              className="flex items-center justify-between gap-2 py-2 text-sm"
            >
              <Link
                href={`/vehiculos/${row.vehicleId}`}
                className="min-w-0 truncate hover:text-(--color-copper) hover:underline"
              >
                {row.name}{' '}
                <span className="text-(--color-ink-faint)">
                  · lote {row.lot}
                </span>
              </Link>
              <div className="flex shrink-0 items-center gap-2">
                {row.currentStateName && (
                  <span className="badge">{row.currentStateName}</span>
                )}
                {canManageVehicles && (
                  <button
                    type="button"
                    onClick={() => handleRemove(row)}
                    disabled={removingId === row.shipmentVehicleId}
                    className="btn btn-icon btn-icon-danger"
                    title="Quitar del embarque"
                  >
                    {removingId === row.shipmentVehicleId ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canManageVehicles && (
        <div className="border-t border-(--color-line) pt-3">
          <p className="label mb-2">Agregar vehículo</p>
          <div className="flex items-center gap-2">
            <VehicleCombobox
              value={picked}
              onChange={handleAdd}
              placeholder="Buscar vehículo para asignar…"
              excludeIds={excluded}
            />
            {adding && (
              <Loader2
                size={14}
                className="animate-spin text-(--color-ink-faint)"
              />
            )}
          </div>
          {excluded.size > 0 && (
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              Los vehículos ya asignados a otro embarque activo no se pueden
              volver a elegir; si igual se intenta, el servidor lo rechaza.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
