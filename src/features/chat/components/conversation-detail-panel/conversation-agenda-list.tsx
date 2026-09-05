import { CalendarDays, CheckSquare } from 'lucide-react'
import { fmtDateTime } from '@/lib/dates'
import { EVENT_STATUS_TREATMENT } from '@/features/agenda/lib/event-status'
import type { ChatMessageWithRefs } from '@/features/chat/types'

const KIND_META = {
  event: { label: 'Evento', Icon: CalendarDays },
  task: { label: 'Tarea', Icon: CheckSquare },
} as const

/**
 * "Eventos y tareas de este chat" — mismo lenguaje visual que `MessageCard`
 * (ícono por tipo + `EVENT_STATUS_TREATMENT` para el color de estado) en vez
 * del color-por-tipo plano del prototipo: acá ya existe un sistema real de
 * tratamiento por estado, usarlo es más consistente que un tercer esquema
 * de color nuevo. Los items sin `.event`/`.task` resuelto ya se filtraron en
 * `getChatConversationAgendaItems` (acceso revocado) — este componente
 * siempre recibe fichas mostrables.
 */
export function ConversationAgendaList({
  items,
}: {
  items: ChatMessageWithRefs[]
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((m) => {
        const kind = m.kind === 'task' ? 'task' : 'event'
        const { label, Icon } = KIND_META[kind]
        const ref = kind === 'event' ? m.event : m.task
        if (!ref) {
          return null
        }
        const status = EVENT_STATUS_TREATMENT[ref.status]
        const when = kind === 'event' ? m.event?.starts_at : m.task?.due_at
        const who = kind === 'task' ? m.task?.assignee_name : null

        return (
          <div
            key={m.id}
            className="flex items-start gap-2 rounded-lg border border-(--color-line) px-2.5 py-2"
          >
            <span
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded"
              style={{ background: status.bg, color: status.fg }}
              title={label}
            >
              <Icon size={12} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium">{ref.title}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-(--color-ink-faint)">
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
          </div>
        )
      })}
    </div>
  )
}
