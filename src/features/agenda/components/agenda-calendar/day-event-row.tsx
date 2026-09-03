import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  formatEventClockTime,
  formatEventTimeMeta,
} from '@/features/agenda/lib/calendar-grid'
import { EVENT_STATUS_TREATMENT } from '@/features/agenda/lib/event-status'
import { EVENT_VISIBILITY_TREATMENT } from '@/features/agenda/lib/event-visibility'
import type { EventRow } from '@/types/database'

/**
 * Fila de la vista Día: barra de color por estado, bloque de hora, título +
 * badge de estado, meta (lugar · responsable · visibilidad) y chevron.
 * Distinto de `EventCard` (genérica, la usa también `AdvisorReminders` para
 * follow-ups sin estado/lugar/responsable) — no la reemplaza, es hermana.
 */
export function DayEventRow({
  event,
  responsibleName,
  onOpen,
}: {
  event: EventRow
  /** null si el creador no está en `creators` (no debe imprimir "undefined"). */
  responsibleName: string | null
  onOpen: () => void
}) {
  const tokens = EVENT_STATUS_TREATMENT[event.status]
  const cancelled = event.status === 'cancelled'

  const metaParts = [
    event.location ?? 'Sin lugar',
    responsibleName,
    EVENT_VISIBILITY_TREATMENT[event.visibility ?? 'private'].label,
  ].filter((part): part is string => !!part)

  return (
    <button type="button" onClick={onOpen} className="w-full text-left">
      <div className="flex items-stretch overflow-hidden rounded-[10px] border border-(--color-line) bg-(--color-card-bg) transition-colors hover:border-(--color-line-strong) hover:shadow-theme-sm">
        <span
          className="w-[5px] flex-none"
          style={{ background: tokens.dot, opacity: tokens.dotOpacity }}
        />

        <div className="flex w-[86px] flex-none flex-col items-center justify-center gap-0.5 border-r border-(--color-line) bg-(--color-section-bg) px-2 py-2.5 text-center">
          <span className="font-mono text-[15px] font-medium tracking-tight text-(--color-ink)">
            {formatEventClockTime(event.starts_at)}
          </span>
          <span className="text-[10.5px] text-(--color-ink-faint)">
            {formatEventTimeMeta(event.starts_at, event.ends_at)}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-[14.5px] font-semibold tracking-tight',
                cancelled && 'line-through',
              )}
              style={{
                color: cancelled
                  ? 'var(--color-ink-faint)'
                  : 'var(--color-ink)',
              }}
            >
              {event.title}
            </span>
            <span
              className="flex-none rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold"
              style={{ background: tokens.bg, color: tokens.fg }}
            >
              {tokens.label}
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-hidden text-[12.5px] text-(--color-ink-soft)">
            {metaParts.map((part, i) => (
              <span key={i} className="flex min-w-0 items-center gap-2">
                {i > 0 && (
                  <span className="h-[3px] w-[3px] flex-none rounded-full bg-(--color-line-strong)" />
                )}
                <span className="truncate">{part}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="flex w-[38px] flex-none items-center justify-center text-(--color-ink-faint)">
          <ChevronRight size={14} />
        </div>
      </div>
    </button>
  )
}
