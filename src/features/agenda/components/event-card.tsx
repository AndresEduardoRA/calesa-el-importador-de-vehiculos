import { CalendarClock, ArrowUpRight } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtDateTime } from '@/lib/utils'

/**
 * Item del listado: por defecto deliberadamente mínimo (nombre + fecha) —
 * ese es el único modo que usa `/agenda`, vía `AgendaListClient`. Todo el
 * resto —estado, visibilidad, lugar, descripción y las acciones— vive en
 * `EventQuickDrawer`, que se abre al pulsar la tarjeta.
 *
 * Las props `originLabel`/`originIcon`/`subtitle`/`note`/`external`/`urgent`
 * son opcionales y solo las usa el feed de recordatorios del asesor
 * (`AdvisorReminders`), que mezcla eventos con follow_ups de leads/vehículos
 * y necesita distinguir el origen de cada item: sin ellas el render es
 * idéntico al de siempre.
 */
export function EventCard({
  title,
  date,
  onOpen,
  dim,
  originLabel,
  originIcon,
  subtitle,
  note,
  external,
  urgent,
}: {
  title: string
  date: string
  onOpen: () => void
  dim?: boolean
  originLabel?: string
  originIcon?: React.ReactNode
  subtitle?: string
  note?: string
  external?: boolean
  urgent?: boolean
}) {
  return (
    <button type="button" onClick={onOpen} className="w-full text-left">
      <Card
        className={`p-4 transition-colors hover:border-(--color-copper) ${dim ? 'opacity-70' : ''} ${urgent ? 'border-(--color-rust)/40 bg-(--color-rust-soft)' : ''}`}
      >
        {originLabel && (
          <span className="badge mb-2">
            {originIcon}
            {originLabel}
          </span>
        )}

        {external ? (
          <div className="flex items-start justify-between gap-2">
            <p className="truncate font-semibold">{title}</p>
            <ArrowUpRight
              size={14}
              className="mt-0.5 shrink-0 text-(--color-ink-faint)"
            />
          </div>
        ) : (
          <p className="truncate font-semibold">{title}</p>
        )}

        {subtitle && (
          <p className="mt-0.5 truncate text-sm text-(--color-ink-soft)">
            {subtitle}
          </p>
        )}

        <p className="mt-1 flex items-center gap-1.5 text-sm text-(--color-ink-soft)">
          <CalendarClock size={13} className="shrink-0" />
          {fmtDateTime(date)}
        </p>

        {note && (
          <p className="mt-1.5 line-clamp-2 text-sm text-(--color-ink-faint)">
            {note}
          </p>
        )}
      </Card>
    </button>
  )
}
