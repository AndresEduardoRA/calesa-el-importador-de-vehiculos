import { CalendarClock } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtDateTime } from '@/lib/utils'
import type { EventRow } from '@/types/database'

/**
 * Item del listado: deliberadamente mínimo (nombre + fecha). Todo el resto
 * —estado, visibilidad, lugar, descripción y las acciones— vive en
 * `EventQuickDrawer`, que se abre al pulsar la tarjeta.
 */
export function EventCard({
  event,
  onOpen,
  dim,
}: {
  event: EventRow
  onOpen: () => void
  dim?: boolean
}) {
  return (
    <button type="button" onClick={onOpen} className="w-full text-left">
      <Card
        className={`p-4 transition-colors hover:border-(--color-copper) ${dim ? 'opacity-70' : ''}`}
      >
        <p className="truncate font-semibold">{event.title}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-(--color-ink-soft)">
          <CalendarClock size={13} className="shrink-0" />
          {fmtDateTime(event.starts_at)}
        </p>
      </Card>
    </button>
  )
}
