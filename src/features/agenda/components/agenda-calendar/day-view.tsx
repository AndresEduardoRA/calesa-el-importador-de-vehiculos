import { useMemo } from 'react'
import { CalendarClock } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { boliviaDateKey } from '@/lib/dates'
import { EventCard } from '@/features/agenda/components/event-card'
import type { EventRow } from '@/types/database'

/**
 * Lista cronológica del día — a propósito distinto del grid-de-horas que usa
 * el prototipo para su pestaña Día (que en realidad reusa el layout de
 * Semana con una sola columna). `EventCard` se usa sin modificar, igual que
 * hoy: todo el detalle de estado vive en el drawer al hacer click, no en la
 * card.
 */
export function DayView({
  fecha,
  events,
  onOpenEvent,
}: {
  fecha: string
  /** Ya acotados por la query al día visible. */
  events: EventRow[]
  onOpenEvent: (id: string) => void
}) {
  const dayEvents = useMemo(
    () =>
      events
        .filter((e) => boliviaDateKey(e.starts_at) === fecha)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    [events, fecha],
  )

  if (dayEvents.length === 0) {
    return (
      <EmptyState
        icon={<CalendarClock size={32} />}
        title="Nada agendado este día"
      />
    )
  }

  return (
    <div className="grid gap-3">
      {dayEvents.map((e) => (
        <EventCard
          key={e.id}
          title={e.title}
          date={e.starts_at}
          onOpen={() => onOpenEvent(e.id)}
        />
      ))}
    </div>
  )
}
