'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import { deleteShipments } from '../actions/shipments-actions'
import type { ShipmentListItem } from '../types'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { ShipmentCard } from './shipment-card'

/**
 * El grid de embarques. Desde G7 la tarjeta **navega** a
 * `/logistica/embarques/<id>` en vez de abrir un drawer, así que este
 * componente conserva el historial de visitados y, para quien puede escribir,
 * la selección múltiple que alimenta el borrado definitivo.
 */
export function ShipmentsListClient({
  list,
  canDelete,
}: {
  list: ShipmentListItem[]
  canDelete: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('shipment')
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [deleting, setDeleting] = useState(false)

  const visibleIds = new Set(list.map((shipment) => shipment.id))
  const selectedIds = [...selected].filter((id) => visibleIds.has(id))
  const allSelected = list.length > 0 && selectedIds.length === list.length

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  function toggleAll() {
    setSelected(
      allSelected ? new Set() : new Set(list.map((shipment) => shipment.id)),
    )
  }

  async function removeSelected() {
    if (selectedIds.length === 0) {
      return
    }
    const noun = selectedIds.length === 1 ? 'embarque' : 'embarques'
    const target =
      selectedIds.length === 1
        ? 'este embarque'
        : `estos ${selectedIds.length} embarques`
    const accepted = await confirm(
      `¿Eliminar definitivamente ${target}? Los vehículos quedarán libres para otro embarque. Los gastos y documentos ya cargados en sus fichas se conservarán.`,
      {
        title: `Eliminar ${noun}`,
        confirmLabel: 'Eliminar definitivamente',
      },
    )
    if (!accepted) {
      return
    }

    setDeleting(true)
    const result = await deleteShipments(selectedIds)
    setDeleting(false)
    if (result.error) {
      toast.error(result.error)
      return
    }

    const deletedCount = result.deletedCount ?? selectedIds.length
    toast.success(
      `${deletedCount} ${deletedCount === 1 ? 'embarque eliminado' : 'embarques eliminados'}`,
    )
    setSelected(new Set())
    router.refresh()
  }

  return (
    <>
      {dialog}
      {canDelete && (
        <div className="mb-3 flex flex-wrap items-center gap-2.5 rounded-xl border border-(--color-line) bg-(--color-paper-soft) px-4 py-3">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={toggleAll}
            aria-label={
              allSelected
                ? 'Desmarcar todos los embarques visibles'
                : 'Seleccionar todos los embarques visibles'
            }
            className="size-3.5 shrink-0 accent-(--color-copper)"
          />
          <span className="text-[12.5px] text-(--color-ink-soft)">
            {selectedIds.length > 0
              ? `${selectedIds.length} seleccionado${selectedIds.length === 1 ? '' : 's'}`
              : 'Seleccionar embarques para eliminar'}
          </span>
          <span className="flex-1" />
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={removeSelected}
              disabled={deleting}
              className="btn btn-ghost btn-sm text-(--color-rust-ink)"
            >
              <Trash2 size={13} />
              {deleting ? 'Eliminando…' : 'Eliminar seleccionados'}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
        {list.map((shipment) => {
          const visitedAt = visited.at('shipment', shipment.id)
          return (
            <ShipmentCard
              key={shipment.id}
              shipment={shipment}
              visitedAt={visitedAt}
              isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
              // El store es de cliente, así que marcar en el clic sigue
              // funcionando con un `Link`. La página del embarque además monta
              // `<MarkVisited>`, que cubre la llegada por deep link.
              onOpen={() => markVisited('shipment', shipment.id)}
              {...(canDelete
                ? {
                    selected: selected.has(shipment.id),
                    onSelectedChange: () => toggle(shipment.id),
                  }
                : {})}
            />
          )
        })}
      </div>
    </>
  )
}
