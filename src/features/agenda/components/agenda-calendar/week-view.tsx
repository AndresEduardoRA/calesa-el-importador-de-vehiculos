import { useMemo, useSyncExternalStore } from 'react'
import { boliviaDateKey, instantToZonedInput } from '@/lib/dates'
import { cn } from '@/lib/utils'
import {
  computeWeekEventLayout,
  groupByDateKey,
  WEEK_VIEW_END_HOUR,
  WEEK_VIEW_ROW_HEIGHT_PX,
  WEEK_VIEW_START_HOUR,
  WEEKDAY_HEADER_FULL,
  type WeekGridDay,
} from '@/features/agenda/lib/calendar-grid'
import type { EventRow } from '@/types/database'
import { EventChip } from './event-chip'

const HOURS = Array.from(
  { length: WEEK_VIEW_END_HOUR - WEEK_VIEW_START_HOUR + 1 },
  (_, i) => WEEK_VIEW_START_HOUR + i,
)
const GRID_HEIGHT_PX = HOURS.length * WEEK_VIEW_ROW_HEIGHT_PX

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * Posición en px de la línea de "ahora", recalculada cada minuto.
 * `useSyncExternalStore` en vez de `useEffect` + estado — mismo motivo que
 * `@/hooks/use-media-query`: evita un set-state en el montaje. `null` en el
 * snapshot de servidor: "ahora" no existe en el server.
 */
function useNowTopPx(): number | null {
  return useSyncExternalStore(
    (onStoreChange) => {
      const id = setInterval(onStoreChange, 60_000)
      return () => clearInterval(id)
    },
    () => {
      const now = instantToZonedInput(
        new Date().toISOString(),
        'America/La_Paz',
      )
      if (!now) {
        return null
      }
      return (
        (now.getHours() - WEEK_VIEW_START_HOUR) * WEEK_VIEW_ROW_HEIGHT_PX +
        (now.getMinutes() / 60) * WEEK_VIEW_ROW_HEIGHT_PX
      )
    },
    () => null,
  )
}

export function WeekView({
  days,
  events,
  onOpenEvent,
}: {
  days: WeekGridDay[]
  /** Ya acotados por la query a la semana visible. */
  events: EventRow[]
  onOpenEvent: (id: string) => void
}) {
  const eventsByDay = useMemo(
    () => groupByDateKey(events, (e) => boliviaDateKey(e.starts_at)),
    [events],
  )
  const nowTopPx = useNowTopPx()
  const showNowLine =
    nowTopPx != null && nowTopPx >= 0 && nowTopPx <= GRID_HEIGHT_PX

  return (
    <div className="overflow-x-auto rounded-2xl border border-(--color-line) bg-(--color-card-bg)">
      <div className="flex min-w-[720px]">
        <div className="w-14 flex-none border-r border-(--color-line)">
          <div className="h-10 border-b border-(--color-line)" />
          {HOURS.map((h) => (
            <div
              key={h}
              style={{ height: WEEK_VIEW_ROW_HEIGHT_PX }}
              className="flex items-start justify-end pr-1.5 text-[10px] text-(--color-ink-faint)"
            >
              {pad2(h)}:00
            </div>
          ))}
        </div>

        {days.map((day) => {
          const dayEvents = eventsByDay.get(day.dateKey) ?? []
          return (
            <div
              key={day.dateKey}
              className="relative flex-1 border-r border-(--color-line) last:border-r-0"
            >
              <div
                className={cn(
                  'flex h-10 flex-col items-center justify-center border-b border-(--color-line)',
                  day.isToday && 'bg-(--color-copper-soft)',
                )}
              >
                <span className="text-[10px] text-(--color-ink-faint) uppercase">
                  {WEEKDAY_HEADER_FULL[day.weekdayIndex]}
                </span>
                <span
                  className={cn(
                    'text-[12px] font-semibold',
                    day.isToday
                      ? 'text-(--color-copper-dark)'
                      : 'text-(--color-ink)',
                  )}
                >
                  {day.dayNumber}
                </span>
              </div>

              {/* overflow-hidden: computeWeekEventLayout no recorta un evento fuera de
                  7-19 (top/height pueden salir del rango) — sin esto, un evento
                  temprano se dibuja encima del header del día. */}
              <div
                className={cn(
                  'relative overflow-hidden',
                  day.isToday && 'bg-(--color-copper-soft)',
                )}
              >
                {HOURS.map((h) => (
                  <div
                    key={h}
                    style={{ height: WEEK_VIEW_ROW_HEIGHT_PX }}
                    className="border-b border-(--color-line)"
                  />
                ))}

                {dayEvents.map((e) => {
                  const layout = computeWeekEventLayout(e.starts_at, e.ends_at)
                  return (
                    <EventChip
                      key={e.id}
                      event={e}
                      variant="week"
                      timeRange={layout.timeRange}
                      style={{
                        top: layout.topPx,
                        height: layout.heightPx,
                        left: 4,
                        right: 4,
                      }}
                      onOpen={() => onOpenEvent(e.id)}
                    />
                  )
                })}

                {day.isToday && showNowLine && (
                  <div
                    className="pointer-events-none absolute right-0 left-0 z-10"
                    style={{ top: nowTopPx }}
                  >
                    <div className="relative h-0 border-t border-(--color-rust)">
                      <span className="absolute -top-1 -left-1 h-2 w-2 rounded-full bg-(--color-rust)" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
