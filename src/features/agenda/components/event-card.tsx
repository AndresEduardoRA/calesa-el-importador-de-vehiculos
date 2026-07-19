import { Card } from '@/components/ui/ui'
import type { EventRow, EventVisibility } from '@/types/database'
import { fmtDateTime } from '@/lib/utils'
import { CalendarClock, MapPin } from 'lucide-react'
import { EventActions } from './agenda-parts/event-actions'
import { setEventStatus } from '@/features/agenda/actions'

const statusLabel: Record<string, string> = {
  pending: 'Pendiente',
  completed: 'Completado',
  cancelled: 'Cancelado',
}

const visibilityLabel: Record<EventVisibility, string> = {
  private: 'Privado',
  public: 'Todos',
  selected: 'Seleccionados',
}

export function EventCard({ event, dim }: { event: EventRow; dim?: boolean }) {
  return (
    <Card
      className={`flex items-start justify-between gap-4 p-4 ${dim ? 'opacity-70' : ''}`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-semibold">{event.title}</p>
          {event.status !== 'pending' && (
            <span className="badge text-xs">{statusLabel[event.status]}</span>
          )}
          <span className="badge text-xs">
            {visibilityLabel[event.visibility ?? 'private']}
          </span>
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--color-ink-soft)]">
          <CalendarClock size={13} /> {fmtDateTime(event.starts_at)}
          {event.ends_at && <> – {fmtDateTime(event.ends_at)}</>}
        </p>
        {event.location && (
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-[var(--color-ink-faint)]">
            <MapPin size={13} /> {event.location}
          </p>
        )}
        {event.description && (
          <p className="mt-2 text-sm text-[var(--color-ink-soft)]">
            {event.description}
          </p>
        )}
      </div>
      <EventActions
        id={event.id}
        status={event.status}
        onStatus={setEventStatus}
      />
    </Card>
  )
}
