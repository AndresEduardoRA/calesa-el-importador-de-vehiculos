'use client'

import { useState } from 'react'
import type { ShipmentListItem } from '../types'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
} from '@/types/database'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { ShipmentCard } from './shipment-card'
import { ShipmentDrawer } from './shipment-drawer'

export function ShipmentsListClient({
  list,
  canWriteShipments,
  ports,
  contactCompanies,
  documentTypes,
  expenseCategories,
  boardStates,
  initialSelectedId,
}: {
  list: ShipmentListItem[]
  canWriteShipments: boolean
  ports: { id: string; name: string }[]
  contactCompanies: { id: string; name: string }[]
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  boardStates: VehicleState[]
  /** Deep link desde la ficha del vehículo (`?open=<shipmentId>`): abre el
   *  drawer de ese embarque sin que el usuario tenga que buscarlo. */
  initialSelectedId?: string | undefined
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId ?? null,
  )
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('shipment')
  // El drawer necesita el ítem "vivo" de `list` (no una copia congelada en el
  // momento del clic): tras editar el embarque, `router.refresh()` trae una
  // `list` nueva con nombres de naviera/puerto actualizados, y esto la
  // recoge sin que el usuario tenga que cerrar y reabrir el drawer.
  const selected = list.find((s) => s.id === selectedId) ?? null

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((shipment) => {
          const visitedAt = visited.at('shipment', shipment.id)
          return (
            <ShipmentCard
              key={shipment.id}
              shipment={shipment}
              visitedAt={visitedAt}
              isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
              onOpen={() => {
                markVisited('shipment', shipment.id)
                setSelectedId(shipment.id)
              }}
            />
          )
        })}
      </div>

      <ShipmentDrawer
        shipment={selected}
        onClose={() => setSelectedId(null)}
        canWriteShipments={canWriteShipments}
        ports={ports}
        contactCompanies={contactCompanies}
        documentTypes={documentTypes}
        expenseCategories={expenseCategories}
        boardStates={boardStates}
      />
    </>
  )
}
