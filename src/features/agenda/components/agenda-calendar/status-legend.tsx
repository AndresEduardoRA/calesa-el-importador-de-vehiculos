import {
  EVENT_STATUS_ORDER,
  EVENT_STATUS_TREATMENT,
} from '@/features/agenda/lib/event-status'

/** Leyenda de los tres estados de evento, debajo de la card del calendario. */
export function StatusLegend() {
  return (
    <div className="flex flex-wrap items-center gap-4 px-1 text-xs text-(--color-ink-faint)">
      {EVENT_STATUS_ORDER.map((status) => (
        <div key={status} className="flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-[3px]"
            style={{
              background: EVENT_STATUS_TREATMENT[status].dot,
              opacity: EVENT_STATUS_TREATMENT[status].dotOpacity,
            }}
          />
          {EVENT_STATUS_TREATMENT[status].label}
        </div>
      ))}
    </div>
  )
}
