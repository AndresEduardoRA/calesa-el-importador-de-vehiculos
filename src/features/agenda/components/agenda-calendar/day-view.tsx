import { useMemo } from 'react'
import { CalendarClock } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { boliviaDateKey } from '@/lib/dates'
import { formatDayTitle } from '@/features/agenda/lib/calendar-grid'
import type { AgendaTask } from '@/features/agenda/queries/agenda-tasks'
import type { EventRow } from '@/types/database'
import { DayEventRow } from './day-event-row'
import { TaskRow } from './task-row'

function lowerFirst(s: string): string {
  return s.length > 0 ? s[0]!.toLowerCase() + s.slice(1) : s
}

/** Item del día ya normalizado a un instante de orden, para mezclar eventos
 *  y tareas cronológicamente sin unificar sus tipos de dominio. */
type DayItem =
  | { kind: 'event'; instant: string; event: EventRow }
  | { kind: 'task'; instant: string; task: AgendaTask }

/**
 * Lista cronológica del día, igual que la pestaña Día del prototipo (una
 * lista de filas, no el grid-de-horas que sí usa su vista Semana) — por eso
 * una tarea (siempre un punto) entra acá sin ningún cambio estructural: ya
 * tolera un evento sin `ends_at` mostrándolo como "hora puntual" en vez de
 * fabricar un rango, mismo caso degenerado que una tarea.
 */
export function DayView({
  fecha,
  events,
  tasks,
  creatorsById,
  peopleById,
  nowISO,
  onOpenEvent,
  onOpenTask,
  onCreateDay,
}: {
  fecha: string
  /** Ya acotados por la query al día visible. */
  events: EventRow[]
  tasks: AgendaTask[]
  /** id de creador → nombre, ver `AgendaCalendarScreen`. */
  creatorsById: Map<string, string>
  /** id de responsable/creador de tarea → nombre. */
  peopleById: Map<string, string>
  nowISO: string
  onOpenEvent: (id: string) => void
  onOpenTask: (id: string) => void
  onCreateDay: (dateKey: string) => void
}) {
  const dayItems = useMemo(() => {
    const items: DayItem[] = [
      ...events
        .filter((e) => boliviaDateKey(e.starts_at) === fecha)
        .map((event): DayItem => ({
          kind: 'event',
          instant: event.starts_at,
          event,
        })),
      ...tasks
        .filter((t) => boliviaDateKey(t.due_at) === fecha)
        .map((task): DayItem => ({ kind: 'task', instant: task.due_at, task })),
    ]
    return items.sort((a, b) => a.instant.localeCompare(b.instant))
  }, [events, tasks, fecha])

  if (dayItems.length === 0) {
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
      {dayItems.map((item) =>
        item.kind === 'event' ? (
          <DayEventRow
            key={item.event.id}
            event={item.event}
            responsibleName={creatorsById.get(item.event.created_by) ?? null}
            onOpen={() => onOpenEvent(item.event.id)}
          />
        ) : (
          <TaskRow
            key={item.task.id}
            task={item.task}
            nowISO={nowISO}
            assigneeName={peopleById.get(item.task.assignee_id) ?? null}
            onOpen={() => onOpenTask(item.task.id)}
          />
        ),
      )}
    </div>
  )
}
