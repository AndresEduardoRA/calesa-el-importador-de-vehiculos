import { useMemo } from 'react'
import { CalendarClock } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { boliviaDateKey } from '@/lib/dates'
import { formatDayTitle } from '@/features/agenda/lib/calendar-grid'
import type { EventRow } from '@/types/database'
import { DayEventRow } from './day-event-row'

function lowerFirst(s: string): string {
  return s.length > 0 ? s[0]!.toLowerCase() + s.slice(1) : s
}

/**
 * Lista cronológica del día, igual que la pestaña Día del prototipo (una
 * lista de filas, no el grid-de-horas que sí usa su vista Semana).
 */
export function DayView({
  fecha,
  events,
  creatorsById,
  onOpenEvent,
  onCreateDay,
}: {
  fecha: string
  /** Ya acotados por la query al día visible. */
  events: EventRow[]
  /** id de creador → nombre, ver `AgendaCalendarScreen`. */
  creatorsById: Map<string, string>
  onOpenEvent: (id: string) => void
  onCreateDay: (dateKey: string) => void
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
        title="Sin eventos este día"
        description={`Nada agendado para ${lowerFirst(formatDayTitle(fecha))}.`}
        action={
          <button
            type="button"
            onClick={() => onCreateDay(fecha)}
            className="btn btn-secondary"
          >
            Agendar evento
          </button>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {dayEvents.map((e) => (
        <DayEventRow
          key={e.id}
          event={e}
          responsibleName={creatorsById.get(e.created_by) ?? null}
          onOpen={() => onOpenEvent(e.id)}
        />
      ))}
    </div>
  )
}
