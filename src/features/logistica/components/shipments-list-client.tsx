'use client'

import type { ShipmentListItem } from '../types'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { ShipmentCard } from './shipment-card'

/**
 * El grid de embarques. Desde G7 la tarjeta **navega** a
 * `/logistica/embarques/<id>` en vez de abrir un drawer, así que este
 * componente ya no orquesta nada: sigue siendo cliente solo porque
 * `useVisitedSnapshot` lee del store del browser.
 */
export function ShipmentsListClient({ list }: { list: ShipmentListItem[] }) {
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('shipment')

  return (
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
          />
        )
      })}
    </div>
  )
}
