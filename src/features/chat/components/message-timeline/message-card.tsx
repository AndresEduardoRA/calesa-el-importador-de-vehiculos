import { CalendarDays, CheckSquare, EyeOff } from 'lucide-react'
import { fmtDateTime } from '@/lib/dates'
import { EVENT_STATUS_TREATMENT } from '@/features/agenda/lib/event-status'
import type { ChatMessageWithRefs } from '@/features/chat/types'

const FICHA_META = {
  event: { label: 'Evento', Icon: CalendarDays },
  task: { label: 'Tarea', Icon: CheckSquare },
} as const

/**
 * Ficha de evento/tarea embebida en un mensaje. `message.event`/`.task` vienen
 * omitidos (no `null`) cuando `can_access_event`/`can_access_task` ya no
 * resuelve para el visor (evento que era `public` al postearse y después
 * pasó a `private`, o el evento/tarea fue borrado en soft-delete — RLS
 * oculta los dos casos de la misma forma) — el mensaje sigue existiendo,
 * pero acá no hay nada que mostrar más que el tipo. No es un error del
 * sistema, es la regla de acceso funcionando: por eso el estado vacío va
 * neutro, no en rojo, y no es clicable (no hay detalle que abrir).
 *
 * Cuando sí hay datos, la tarjeta entera es el trigger de `onOpen` (abre
 * `ChatFichaDrawer` con más detalle y las acciones reales) — sin botones
 * propios, mismo patrón que los "pills" de evento/tarea en `/agenda`
 * (`MonthView`/`WeekView`/`DayView`: resumen clicable, las acciones viven en
 * el drawer que abren).
 */
export function MessageCard({
  message,
  onOpen,
}: {
  message: ChatMessageWithRefs
  /** undefined ⇒ sin acceso a los datos (ver arriba): la tarjeta queda inerte. */
  onOpen?: () => void
}) {
  const kind = message.kind === 'task' ? 'task' : 'event'
  const { label, Icon } = FICHA_META[kind]
  const ref = kind === 'event' ? message.event : message.task

  if (!ref) {
    return (
      <div className="min-w-[260px] overflow-hidden rounded-xl border border-(--color-line) bg-(--color-surface)">
        <div className="flex items-center gap-2 border-b border-(--color-line) bg-(--color-surface-2) px-3 py-2">
          <Icon size={14} className="text-(--color-ink-faint)" />
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-(--color-ink-faint)">
            {label}
          </span>
        </div>
        <div className="flex items-center gap-2 px-3 py-3 text-sm text-(--color-ink-faint)">
          <EyeOff size={15} className="shrink-0" />
          Ya no tenés acceso a este contenido.
        </div>
      </div>
    )
  }

  const status = EVENT_STATUS_TREATMENT[ref.status]
  const when =
    kind === 'event' ? message.event?.starts_at : message.task?.due_at
  const who = kind === 'task' ? message.task?.assignee_name : null

  return (
    <button
      type="button"
      onClick={onOpen}
      className="min-w-[260px] overflow-hidden rounded-xl border border-(--color-line) bg-(--color-surface) text-left transition-colors hover:border-(--color-line-strong) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-copper)"
    >
      <div
        className="flex items-center gap-2 px-3 py-2"
        style={{ background: status.bg, color: status.fg }}
      >
        <Icon size={14} />
        <span className="text-[10.5px] font-bold uppercase tracking-wider">
          {label}
        </span>
        <span className="ml-auto text-[11px] opacity-85">{status.label}</span>
      </div>
      <div className="px-3 py-3">
        <p className="mb-1.5 text-sm font-semibold">{ref.title}</p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-(--color-ink-soft)">
          {when && <span className="font-mono">{fmtDateTime(when)}</span>}
          {who && (
            <>
              <span
                className="h-0.5 w-0.5 rounded-full bg-(--color-ink-faint)"
                aria-hidden
              />
              <span>{who}</span>
            </>
          )}
        </div>
      </div>
    </button>
  )
}
