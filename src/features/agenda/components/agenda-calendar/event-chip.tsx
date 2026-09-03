import { cn } from '@/lib/utils'
import {
  eventChipDimOpacity,
  EVENT_STATUS_TREATMENT,
} from '@/features/agenda/lib/event-status'
import type { EventRow } from '@/types/database'

export type EventChipVariant = 'month' | 'week'

/** Versión compacta de `EventCard` para celdas de Mes y bloques de Semana. */
export function EventChip({
  event,
  variant,
  dim,
  timeRange,
  style,
  onOpen,
}: {
  event: EventRow
  variant: EventChipVariant
  /** Celdas de arrastre (mes anterior/siguiente en Mes). */
  dim?: boolean
  /** Solo variant="week": "09:00–10:00". */
  timeRange?: string
  /** Solo variant="week": posición absoluta calculada por WeekView. */
  style?: React.CSSProperties
  onOpen: () => void
}) {
  const tokens = EVENT_STATUS_TREATMENT[event.status]
  const cancelled = event.status === 'cancelled'

  // No debe burbujear al onClick de la celda/columna contenedora.
  function handleClick(e: React.MouseEvent) {
    e.stopPropagation()
    onOpen()
  }

  if (variant === 'week') {
    return (
      <button
        type="button"
        onClick={handleClick}
        style={{ ...style, background: tokens.bg, borderLeftColor: tokens.dot }}
        className="absolute overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-left"
      >
        <span
          className={cn(
            'block truncate text-[11.5px] font-semibold',
            cancelled && 'line-through',
          )}
          style={{ color: tokens.fg }}
        >
          {event.title}
        </span>
        {timeRange && (
          <span
            className="block font-mono text-[10px] opacity-70"
            style={{ color: tokens.fg }}
          >
            {timeRange}
          </span>
        )}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      style={{
        background: tokens.bg,
        opacity: eventChipDimOpacity(event.status, !!dim),
      }}
      className="flex w-full items-center gap-1.5 overflow-hidden rounded px-1.5 py-0.5 text-left"
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ background: tokens.dot, opacity: tokens.dotOpacity }}
      />
      <span
        className={cn(
          'truncate text-[11.5px] font-medium',
          cancelled && 'line-through',
        )}
        style={{ color: tokens.fg }}
      >
        {event.title}
      </span>
    </button>
  )
}
