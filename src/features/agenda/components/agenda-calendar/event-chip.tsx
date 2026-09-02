import { cn } from '@/lib/utils'
import type { EventRow, FollowUpStatus } from '@/types/database'

export type EventChipVariant = 'month' | 'week'

/**
 * `pending` (default) va sin color forzado — CLAUDE.md: "el estado por
 * defecto va sin color". `completed`/`cancelled` sí lo llevan, coherente con
 * el resto del badge system (verde = positivo, apagado = de-enfatizado).
 * Chip coloreado completo, no una píldora de texto chica, así que se resuelve
 * con `style` inline sobre variables del tema (mismo criterio que
 * `shipment-card.tsx` en logística), no con clases `badge-*`.
 */
export const EVENT_STATUS_TOKENS: Record<
  FollowUpStatus,
  { bg: string; fg: string; dot: string }
> = {
  pending: {
    bg: 'var(--color-surface-3)',
    fg: 'var(--color-ink-soft)',
    dot: 'var(--color-ink-faint)',
  },
  completed: {
    bg: 'var(--color-pine-soft)',
    fg: 'var(--color-pine-ink)',
    dot: 'var(--color-pine)',
  },
  cancelled: {
    bg: 'var(--color-surface-3)',
    fg: 'var(--color-ink-faint)',
    dot: 'var(--color-ink-faint)',
  },
}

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
  const tokens = EVENT_STATUS_TOKENS[event.status]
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
      style={{ background: tokens.bg, opacity: dim ? 0.6 : 1 }}
      className="flex w-full items-center gap-1.5 overflow-hidden rounded px-1.5 py-0.5 text-left"
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ background: tokens.dot }}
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
