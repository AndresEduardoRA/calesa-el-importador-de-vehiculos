import { quoteReferenceLabel } from '@/features/cotizaciones/lib/quote-pairs'
import {
  Car,
  CalendarDays,
  CheckSquare,
  EyeOff,
  FileText,
  User,
} from 'lucide-react'
import { fmtDateTime } from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import { OriginTag } from '@/components/ui/origin-tag'
import { EVENT_STATUS_TREATMENT } from '@/features/agenda/lib/event-status'
import type { ChatMessageWithRefs } from '@/features/chat/types'

/** Exportado: `MessageQuotePreview` reusa el mismo mapa icono/label para la cita, en vez de duplicarlo. */
export const FICHA_META = {
  event: { label: 'Evento', Icon: CalendarDays },
  task: { label: 'Tarea', Icon: CheckSquare },
  vehicle: { label: 'Vehículo', Icon: Car },
  lead: { label: 'Lead', Icon: User },
  quote: { label: 'Cotización', Icon: FileText },
} as const

export type FichaKind = keyof typeof FICHA_META

/** Exportado: `MessageQuotePreview` muestra el mismo texto cuando la ficha citada no resuelve — nunca una redacción propia que pueda divergir. */
export const NO_ACCESS_TEXT = 'Ya no tenés acceso a este contenido.'

/**
 * La ficha quedó HUÉRFANA: el registro se purgó y el FK puso la referencia en
 * `NULL` (`docs/DECISIONES.md` › «Vehículos, catálogo y papelera» — `chat_messages.{vehicle_id,
 * quote_id}` pasaron a `ON DELETE SET NULL` en la etapa 7). Es un estado
 * distinto de "no tenés acceso": ahí el registro existe y es la regla de
 * acceso funcionando; acá ya no existe para nadie, y decir «no tenés acceso»
 * mandaría a buscar un permiso que nadie puede dar. Sólo vehículo y
 * cotización: `event_id`/`task_id`/`lead_id` siguen en `RESTRICT`, sus dueños
 * no se purgan, y una referencia nula ahí sería imposible.
 *
 * Exportado por lo mismo que `NO_ACCESS_TEXT`: `MessageQuotePreview` cita con
 * el mismo texto.
 */
export const PURGED_TEXT = {
  vehicle: 'Vehículo eliminado',
  quote: 'Cotización eliminada',
} as const

/**
 * ¿Es una ficha huérfana? `kind` dice de qué es la ficha y la columna dice
 * que ya no apunta a nada: sólo el SET NULL de la purga puede dejarlas así
 * (al insertar, `trg_chat_messages_require_ficha_ref` exige la referencia).
 */
export function fichaPurgedText(
  message: Pick<ChatMessageWithRefs, 'kind' | 'vehicle_id' | 'quote_id'>,
): string | null {
  if (message.kind === 'vehicle' && message.vehicle_id == null) {
    return PURGED_TEXT.vehicle
  }
  if (message.kind === 'quote' && message.quote_id == null) {
    return PURGED_TEXT.quote
  }
  return null
}

/**
 * Ficha embebida en un mensaje — evento/tarea/vehículo/lead/cotización.
 * `message.event`/`.task`/`.vehicle`/`.lead`/`.quote` vienen omitidos (no
 * `null`) cuando el visor no alcanza esa fila (evento que era `public` al
 * postearse y después pasó a `private`, un registro borrado en soft-delete,
 * o — para vehicle/lead/quote — simplemente porque la RLS propia de ese
 * dominio no le da acceso a QUIEN MIRA, sin importar quién posteó la ficha:
 * ver `hydrateChatMessages` y el README de `chat`). El mensaje sigue
 * existiendo, pero acá no hay nada que mostrar más que el tipo — no es un
 * error del sistema, es la regla de acceso funcionando: por eso el estado
 * vacío va neutro, no en rojo, y no es clicable (no hay detalle que abrir).
 * Mostrar el tipo sin más datos es intencional también para lead: ni
 * siquiera el nombre debe filtrar cuando no hay acceso.
 *
 * Cuando sí hay datos, la tarjeta entera es el trigger de `onOpen` (abre
 * `ChatFichaDrawer` con más detalle) — sin botones propios, mismo patrón que
 * los "pills" de evento/tarea en `/agenda`.
 */
export function MessageCard({
  message,
  onOpen,
}: {
  message: ChatMessageWithRefs
  /** undefined ⇒ sin acceso a los datos (ver arriba): la tarjeta queda inerte. */
  onOpen?: () => void
}) {
  const kind = message.kind as FichaKind
  const { label, Icon } = FICHA_META[kind]

  const purged = fichaPurgedText(message)

  if (kind === 'event' || kind === 'task') {
    const ref = kind === 'event' ? message.event : message.task
    if (!ref) {
      return <EmptyFicha label={label} Icon={Icon} />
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

  // vehicle / lead / quote: sin "status" que colorear (no son follow-ups) —
  // header neutro, mismo idioma visual que el estado vacío de más abajo.
  const ref =
    kind === 'vehicle'
      ? message.vehicle
      : kind === 'lead'
        ? message.lead
        : message.quote

  if (!ref) {
    return (
      <EmptyFicha
        label={label}
        Icon={Icon}
        {...(purged ? { text: purged } : {})}
      />
    )
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      className="min-w-[260px] overflow-hidden rounded-xl border border-(--color-line) bg-(--color-surface) text-left transition-colors hover:border-(--color-line-strong) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-copper)"
    >
      <div className="flex items-center gap-2 border-b border-(--color-line) bg-(--color-surface-2) px-3 py-2">
        <Icon size={14} className="text-(--color-ink-soft)" />
        <span className="text-[10.5px] font-bold uppercase tracking-wider text-(--color-ink-soft)">
          {label}
        </span>
        {kind === 'quote' && message.quote && (
          <span className="ml-auto">
            <OriginTag source={message.quote.import_source} />
          </span>
        )}
      </div>
      <div className="px-3 py-3">
        {kind === 'vehicle' && message.vehicle && (
          <>
            <p className="mb-1 text-sm font-semibold">{message.vehicle.name}</p>
            {message.vehicle.lot && (
              <p className="font-mono text-xs text-(--color-ink-soft)">
                Lote {message.vehicle.lot}
              </p>
            )}
          </>
        )}
        {kind === 'lead' && message.lead && (
          <p className="text-sm font-semibold">{message.lead.full_name}</p>
        )}
        {kind === 'quote' && message.quote && (
          <>
            <p className="mb-1 text-sm font-semibold">
              {quoteReferenceLabel(message.quote)}
            </p>
            {message.quote.computed_total_usd != null && (
              <p className="font-mono text-xs text-(--color-ink-soft)">
                {fmtUsd(message.quote.computed_total_usd)}
              </p>
            )}
          </>
        )}
      </div>
    </button>
  )
}

/**
 * Ficha sin nada que mostrar. Dos motivos, mismo tratamiento visual (neutro,
 * no clicable, nunca en rojo — no es un error del sistema): el lector no
 * alcanza la fila (`text` por defecto), o el registro se purgó y la ficha
 * quedó huérfana (`text` = `PURGED_TEXT.*`). La conversación sigue entera:
 * el mensaje no se borra ni se reescribe, sólo se queda sin ficha.
 */
function EmptyFicha({
  label,
  Icon,
  text = NO_ACCESS_TEXT,
}: {
  label: string
  Icon: (typeof FICHA_META)[FichaKind]['Icon']
  text?: string
}) {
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
        {text}
      </div>
    </div>
  )
}
