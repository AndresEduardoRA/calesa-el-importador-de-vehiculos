import { CalendarClock, ArrowUpRight } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import {
  VisitedBadgeSlot,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import { fmtDateTime } from '@/lib/utils'

/**
 * Item del listado: por defecto deliberadamente mínimo (nombre + fecha) —
 * ese es el único modo que usa `/agenda`, vía la vista Día del calendario
 * (`DayView`). Todo el resto —estado, visibilidad, lugar, descripción y las
 * acciones— vive en `EventQuickDrawer`, que se abre al pulsar la tarjeta.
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
  visitedAt,
  isLastVisited,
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
  /**
   * Timestamp de la última vez que se abrió, o `null`. Opcional porque
   * `AdvisorReminders` reusa esta card para follow-ups, que no son eventos.
   */
  visitedAt?: number | null | undefined
  /** Si esta es la card del "último visto" de su kind. Lo baja el listado. */
  isLastVisited?: boolean
}) {
  const visited = visitedAt != null

  // `urgent` sigue mandando sobre el fondo: un recordatorio vencido pesa más
  // que saber si ya lo abriste.
  const titleNode = (
    <p
      className={`flex min-w-0 items-center gap-1.5 font-semibold ${visitedTitleClass(visited)}`}
    >
      {visited && <VisitedDot />}
      <span className="truncate">{title}</span>
    </p>
  )

  return (
    <button type="button" onClick={onOpen} className="w-full min-w-0 text-left">
      <Card
        className={`p-4 transition-colors hover:border-(--color-copper) ${dim ? 'opacity-70' : ''} ${urgent ? 'border-(--color-rust)/40 bg-(--color-rust-soft)' : visitedCardClass(visited)}`}
      >
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {originLabel && (
            <span className="badge">
              {originIcon}
              {originLabel}
            </span>
          )}
          <VisitedBadgeSlot at={visitedAt ?? null} last={isLastVisited} />
        </div>

        {external ? (
          <div className="flex items-start justify-between gap-2">
            {titleNode}
            <ArrowUpRight
              size={14}
              className="mt-0.5 shrink-0 text-(--color-ink-faint)"
            />
          </div>
        ) : (
          titleNode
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
