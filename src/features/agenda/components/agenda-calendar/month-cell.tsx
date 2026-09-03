import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { MonthGridCell } from '@/features/agenda/lib/calendar-grid'
import { EVENT_STATUS_TREATMENT } from '@/features/agenda/lib/event-status'
import type { EventRow } from '@/types/database'
import { EventChip } from './event-chip'

const MAX_CHIPS = 3

export function MonthCell({
  cell,
  events,
  isMobile,
  onOpenEvent,
  onPickDay,
  onCreateDay,
}: {
  cell: MonthGridCell
  /** Ya acotados a este día (ver MonthView). */
  events: EventRow[]
  isMobile: boolean
  onOpenEvent: (id: string) => void
  onPickDay: (dateKey: string) => void
  onCreateDay: (dateKey: string) => void
}) {
  // Mobile: sin chips, solo puntos de color — no entran títulos en 58px.
  const shown = isMobile ? [] : events.slice(0, MAX_CHIPS)
  const overflow = events.length - shown.length
  const dots = isMobile ? events.slice(0, MAX_CHIPS) : []

  function pick() {
    onPickDay(cell.dateKey)
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={pick}
      onKeyDown={(e) => {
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
          {dots.map((e) => (
            <span
              key={e.id}
              className="h-1.5 w-1.5 rounded-full"
              style={{
                background: EVENT_STATUS_TREATMENT[e.status].dot,
                opacity: EVENT_STATUS_TREATMENT[e.status].dotOpacity,
              }}
            />
          ))}
        </div>
      ) : (
        <div className="mt-1 flex flex-col gap-1">
          {shown.map((e) => (
            <EventChip
              key={e.id}
              event={e}
              variant="month"
              dim={!cell.inCurrentMonth}
              onOpen={() => onOpenEvent(e.id)}
            />
          ))}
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
