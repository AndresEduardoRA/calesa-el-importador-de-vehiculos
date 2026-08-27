'use client'

import { useState } from 'react'
import type { EventRow } from '@/types/database'
import type { ActionResult } from '@/features/agenda/types'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { EventCard } from './event-card'
import { EventQuickDrawer } from './event-quick-drawer'

/**
 * Dueño del estado del listado: qué evento tiene el drawer abierto.
 *
 * Guarda el **id** y no la fila: tras `setEventStatus` → `router.refresh()`
 * llegan props nuevas, y derivar el evento de `events` mantiene el drawer
 * sincronizado. Si el evento sale de la pestaña actual (p. ej. al cancelarlo
 * pasa a "pasados"), `find` devuelve `undefined` y el drawer se cierra solo.
 */
export function AgendaListClient({
  events,
  onStatus,
  dim,
}: {
  events: EventRow[]
  onStatus: (
    id: string,
    status: 'pending' | 'completed' | 'cancelled',
  ) => Promise<ActionResult>
  dim?: boolean
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('event')
  const selected = events.find((e) => e.id === selectedId) ?? null

  return (
    <>
      <div className="grid gap-3">
        {events.map((event) => {
          const visitedAt = visited.at('event', event.id)
          return (
            <EventCard
              key={event.id}
              title={event.title}
              date={event.starts_at}
              visitedAt={visitedAt}
              isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
              onOpen={() => {
                markVisited('event', event.id)
                setSelectedId(event.id)
              }}
              {...(dim ? { dim } : {})}
            />
          )
        })}
      </div>

      <EventQuickDrawer
        event={selected}
        onClose={() => setSelectedId(null)}
        onStatus={onStatus}
      />
    </>
  )
}
