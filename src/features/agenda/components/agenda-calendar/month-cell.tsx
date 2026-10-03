import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { MonthGridCell } from '@/features/agenda/lib/calendar-grid'
import { EVENT_STATUS_TREATMENT } from '@/features/agenda/lib/event-status'
import {
  resolveTaskVisualStatus,
  TASK_STATUS_TREATMENT,
} from '@/features/agenda/lib/task-status'
import type { AgendaTask } from '@/features/agenda/queries/agenda-tasks'
import type { EventRow } from '@/types/database'
import { EventChip } from './event-chip'
import { TaskChip } from './task-chip'

const MAX_CHIPS = 3

/** Item de la celda ya normalizado a un instante de orden, para mezclar
 *  eventos y tareas cronológicamente sin unificar sus tipos de dominio. */
type CellItem =
  | { kind: 'event'; instant: string; event: EventRow }
  | { kind: 'task'; instant: string; task: AgendaTask }

export function MonthCell({
  cell,
  events,
  tasks,
  isMobile,
  nowISO,
  onOpenEvent,
  onOpenTask,
  onPickDay,
  onCreateDay,
}: {
  cell: MonthGridCell
  /** Ya acotados a este día (ver MonthView). */
  events: EventRow[]
  tasks: AgendaTask[]
  isMobile: boolean
  nowISO: string
  onOpenEvent: (id: string) => void
  onOpenTask: (id: string) => void
  onPickDay: (dateKey: string) => void
  onCreateDay: (dateKey: string) => void
}) {
  const items: CellItem[] = [
    ...events.map((event): CellItem => ({
      kind: 'event',
      instant: event.starts_at,
      event,
    })),
    ...tasks.map((task): CellItem => ({
      kind: 'task',
      instant: task.due_at,
      task,
    })),
  ].sort((a, b) => a.instant.localeCompare(b.instant))

  // Mobile: sin chips, solo puntos de color — no entran títulos en 58px.
  const shown = isMobile ? [] : items.slice(0, MAX_CHIPS)
  const overflow = items.length - shown.length
  const dots = isMobile ? items.slice(0, MAX_CHIPS) : []

  function pick() {
    onPickDay(cell.dateKey)
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={pick}
      onKeyDown={(e) => {
        // Sólo si el foco está en la card: los keydown de un modal o botón interno suben hasta acá.
        if (e.target !== e.currentTarget) {
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          pick()
        }
      }}
      className={cn(
        'group relative flex cursor-pointer flex-col border-r border-b border-(--color-line) text-left',
        isMobile ? 'min-h-[58px] p-1.5' : 'min-h-[112px] p-2',
        !cell.inCurrentMonth && 'bg-(--color-section-bg)',
      )}
    >
      {!isMobile && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onCreateDay(cell.dateKey)
          }}
          aria-label="Nuevo evento este día"
          className="absolute right-1.5 bottom-1.5 rounded p-0.5 text-(--color-ink-faint) opacity-0 hover:bg-(--color-surface-2) focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Plus size={13} />
        </button>
      )}
      <div className="flex items-center justify-between">
        <span
          className={cn(
            'text-[11.5px] font-medium',
            cell.isToday
              ? 'flex h-5 min-w-5 items-center justify-center rounded-full bg-(--color-copper) text-white'
              : cell.inCurrentMonth
                ? 'text-(--color-ink-soft)'
                : 'text-(--color-line-strong)',
          )}
        >
          {cell.dayNumber}
        </span>
        {cell.isToday && !isMobile && (
          <span className="text-[9.5px] font-semibold tracking-wide text-(--color-copper) uppercase">
            hoy
          </span>
        )}
      </div>

      {isMobile ? (
        <div className="mt-1 flex flex-wrap justify-center gap-1">
          {dots.map((item) =>
            item.kind === 'event' ? (
              <span
                key={item.event.id}
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  background: EVENT_STATUS_TREATMENT[item.event.status].dot,
                  opacity: EVENT_STATUS_TREATMENT[item.event.status].dotOpacity,
                }}
              />
            ) : (
              // Cuadrado, no redondo — distingue una tarea de un evento aun
              // en el punto de color de mobile.
              <span
                key={item.task.id}
                className="h-1.5 w-1.5"
                style={{
                  background:
                    TASK_STATUS_TREATMENT[
                      resolveTaskVisualStatus(item.task, nowISO)
                    ].dot,
                  opacity:
                    TASK_STATUS_TREATMENT[
                      resolveTaskVisualStatus(item.task, nowISO)
                    ].dotOpacity,
                }}
              />
            ),
          )}
        </div>
      ) : (
        <div className="mt-1 flex flex-col gap-1">
          {shown.map((item) =>
            item.kind === 'event' ? (
              <EventChip
                key={item.event.id}
                event={item.event}
                variant="month"
                dim={!cell.inCurrentMonth}
                onOpen={() => onOpenEvent(item.event.id)}
              />
            ) : (
              <TaskChip
                key={item.task.id}
                task={item.task}
                variant="month"
                dim={!cell.inCurrentMonth}
                nowISO={nowISO}
                onOpen={() => onOpenTask(item.task.id)}
              />
            ),
          )}
          {overflow > 0 && (
            <span className="pl-1 text-[10.5px] text-(--color-ink-faint)">
              +{overflow} más
            </span>
          )}
        </div>
      )}
    </div>
  )
}
