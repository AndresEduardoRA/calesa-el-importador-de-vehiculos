import Link from 'next/link'
import { CalendarDays, CheckSquare } from 'lucide-react'
import { cn, initials } from '@/lib/utils'
import { relativeTime } from '@/lib/dates'
import type { ChatConversationListItem } from '@/features/chat/types'

const PREVIEW_ICON = {
  event: CalendarDays,
  task: CheckSquare,
} as const

/**
 * Preview del último mensaje. `last_message_body` es NULL a propósito para
 * `kind = 'event'|'task'` (el título vive en `events`/`tasks`, que esta vista
 * no joinea) — por eso esos dos casos muestran una etiqueta genérica en vez
 * de un título inventado.
 */
function ConversationPreview({
  kind,
  body,
}: {
  kind: string | null
  body: string | null
}) {
  if (kind === 'event' || kind === 'task') {
    const Icon = PREVIEW_ICON[kind]
    return (
      <span className="flex min-w-0 items-center gap-1">
        <Icon size={12} className="shrink-0 text-(--color-ink-faint)" />
        <span className="truncate">
          {kind === 'event' ? 'Evento' : 'Tarea'}
        </span>
      </span>
    )
  }

  if (!body) {
    return <span className="truncate italic">Sin mensajes todavía</span>
  }

  return <span className="truncate">{body}</span>
}

export function ConversationListItem({
  conversation,
  active,
  onSelect,
}: {
  conversation: ChatConversationListItem
  active: boolean
  /**
   * Cuando está presente (el widget flotante), reemplaza la navegación a
   * `/chat?c=` por una selección in-place — el widget no debe abandonar la
   * página en la que está. Ausente, se comporta igual que siempre.
   */
  onSelect?: (id: string) => void
}) {
  const isGroup = conversation.kind === 'group'
  const unread = conversation.unread_count

  return (
    <Link
      href={`/chat?c=${conversation.id}`}
      className={cn(
        'relative flex items-center gap-3 rounded-lg px-2.5 py-2.5 transition-colors hover:bg-(--color-surface-2)',
        active && 'bg-(--color-surface-2)',
      )}
      {...(onSelect
        ? {
            onClick: (e: React.MouseEvent) => {
              e.preventDefault()
              onSelect(conversation.id)
            },
          }
        : {})}
    >
      {active && (
        <span
          aria-hidden
          className="absolute top-2.5 bottom-2.5 left-0 w-0.5 rounded-r-sm bg-(--color-copper)"
        />
      )}
      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center text-xs font-bold bg-copper-soft text-(--color-copper-dark)',
          isGroup ? 'rounded-lg' : 'rounded-full',
        )}
      >
        {initials(conversation.display_name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span
            className={cn(
              'truncate text-sm',
              active || unread > 0 ? 'font-semibold' : 'font-medium',
            )}
          >
            {conversation.display_name}
          </span>
          <span className="ml-auto shrink-0 font-mono text-[10.5px] text-(--color-ink-faint)">
            {relativeTime(conversation.last_activity_at)}
          </span>
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-xs text-(--color-ink-soft)">
            <ConversationPreview
              kind={conversation.last_message_kind}
              body={conversation.last_message_body}
            />
          </span>
          {unread > 0 && (
            <span className="flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-(--color-copper) px-1 text-[0.6rem] font-bold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </span>
      </span>
    </Link>
  )
}
