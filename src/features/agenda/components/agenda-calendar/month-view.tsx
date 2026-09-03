import { useMemo } from 'react'
import { boliviaDateKey } from '@/lib/dates'
import {
  groupByDateKey,
  WEEKDAY_HEADER_FULL,
  WEEKDAY_HEADER_LETTERS,
  type MonthGridWeek,
} from '@/features/agenda/lib/calendar-grid'
import type { EventRow } from '@/types/database'
import { MonthCell } from './month-cell'

export function MonthView({
  weeks,
  events,
  isMobile,
  onOpenEvent,
  onPickDay,
  onCreateDay,
}: {
  weeks: MonthGridWeek[]
  /** Ya acotados por la query al rango visible de la grilla (con arrastre). */
  events: EventRow[]
  isMobile: boolean
  onOpenEvent: (id: string) => void
  onPickDay: (dateKey: string) => void
  onCreateDay: (dateKey: string) => void
}) {
  const eventsByDay = useMemo(
    () => groupByDateKey(events, (e) => boliviaDateKey(e.starts_at)),
    [events],
  )
  const headerLabels = isMobile ? WEEKDAY_HEADER_LETTERS : WEEKDAY_HEADER_FULL

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg)">
      <div className="grid grid-cols-7 border-b border-(--color-line) bg-(--color-section-bg)">
        {headerLabels.map((label, i) => (
          <div
            key={`${label}-${i}`}
            className="border-r border-(--color-line) p-2 text-center text-[10.5px] font-semibold tracking-wide text-(--color-ink-faint) uppercase last:border-r-0"
          >
            {label}
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week.cells[0]!.dateKey} className="grid grid-cols-7">
          {week.cells.map((cell) => (
            <MonthCell
              key={cell.dateKey}
              cell={cell}
              events={eventsByDay.get(cell.dateKey) ?? []}
              isMobile={isMobile}
              onOpenEvent={onOpenEvent}
              onPickDay={onPickDay}
              onCreateDay={onCreateDay}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
