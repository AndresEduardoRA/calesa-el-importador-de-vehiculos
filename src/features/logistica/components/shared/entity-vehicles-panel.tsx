'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import type { ActionResult, EntityVehicleRow } from '../../types'

/**
 * Lista de vehículos consolidados en una entidad de operación masiva
 * (embarque o declaración aduanera) + asignar/quitar vía `VehicleCombobox`.
 * Mecánica idéntica en ambos casos; lo que cambia por entidad se pasa como
 * prop: el mensaje de confirmación/toast (el género y el sustantivo
 * difieren: "del embarque" vs. "de la declaración"), el fetcher de ids
 * excluidos (cada entidad tiene su propio índice único parcial de "activo a
 * la vez") y la barra de operaciones masivas (`toolbar`, contenido propio de
 * cada feature).
 */
export function EntityVehiclesPanel({
  vehicles,
  canWrite,
  canManageVehicles,
  onAddVehicle,
  onRemoveVehicle,
  fetchExcludedIds,
  emptyMessage,
  excludeHint,
  confirmRemoveMessage,
  addedToast,
  removedToast,
  toolbar,
}: {
  vehicles: EntityVehicleRow[]
  canWrite: boolean
  /** `canWrite` intersecado con la regla propia de la entidad sobre hasta
   *  qué punto de su ciclo se puede tocar la composición (ej. embarque
   *  `planned`, declaración sin `aforo_channel` asignado). */
  canManageVehicles: boolean
  onAddVehicle: (vehicleId: string) => Promise<ActionResult>
  onRemoveVehicle: (entityVehicleId: string) => Promise<ActionResult>
  fetchExcludedIds: () => Promise<Set<string>>
  emptyMessage: string
  excludeHint: string
  confirmRemoveMessage: (row: EntityVehicleRow) => string
  addedToast: string
  removedToast: string
  toolbar?: React.ReactNode
}) {
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [picked, setPicked] = useState<VehiclePick>(null)
  const [adding, setAdding] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  useEffect(() => {
    if (!canManageVehicles) {
      return
    }
    fetchExcludedIds().then(setExcluded)
  }, [canManageVehicles, fetchExcludedIds, vehicles.length])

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
    toast.success(addedToast)
  }

  async function handleRemove(row: EntityVehicleRow) {
    if (!(await confirm(confirmRemoveMessage(row)))) {
      return
    }
    setRemovingId(row.entityVehicleId)
    const res = await onRemoveVehicle(row.entityVehicleId)
    setRemovingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(removedToast)
  }

  return (
    <div className="space-y-4">
      {dialog}

      {canWrite && toolbar && (
        <div className="flex flex-wrap gap-2 border-b border-(--color-line) pb-3">
          {toolbar}
        </div>
      )}

      {vehicles.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">{emptyMessage}</p>
      ) : (
        <ul className="divide-y divide-(--color-line)">
          {vehicles.map((row) => (
            <li
              key={row.entityVehicleId}
              className="flex items-center justify-between gap-2 py-2 text-sm"
            >
              <Link
                href={`/vehiculos/usa/${row.vehicleId}`}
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
                    disabled={removingId === row.entityVehicleId}
                    className="btn btn-icon btn-icon-danger"
                    title="Quitar"
                  >
                    {removingId === row.entityVehicleId ? (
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
              {excludeHint}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
