import { cn, initials } from '@/lib/utils'
import { relativeTime } from '@/lib/dates'
import { MessageCard } from './message-card'
import { MessageQuotePreview } from './message-quote-preview'
import type { ChatMessageWithRefs } from '@/features/chat/types'

export function MessageBubble({
  message,
  own,
  showMeta,
  isGroup,
  onConvertToTask,
  onOpenFicha,
  onReply,
  onJumpToMessage,
  highlighted,
}: {
  message: ChatMessageWithRefs
  own: boolean
  /** Primer mensaje de una racha consecutiva del mismo remitente ajeno. */
  showMeta: boolean
  /** En un directo el remitente ajeno ya está en el header de la columna. */
  isGroup: boolean
  /** Abre `ChatCreateModal` en modo tarea, prellenada con este mensaje. */
  onConvertToTask: (body: string) => void
  /** Abre `ChatFichaDrawer` para esta ficha de evento/tarea. */
  onOpenFicha: (message: ChatMessageWithRefs) => void
  /** Precarga este mensaje como cita en el composer. */
  onReply: (message: ChatMessageWithRefs) => void
  /** Salta al mensaje citado por `message.reply_to_message_id` en el hilo. */
  onJumpToMessage: (id: string) => void
  /** Breve resalte tras saltar acá desde una cita — ver `MessageList#jumpToMessage`. */
  highlighted?: boolean
}) {
  const isFicha = message.kind !== 'text'

  return (
    <div
      id={`chat-message-${message.id}`}
      className={cn(
        'flex max-w-[min(420px,85%)] items-end gap-2 rounded-2xl transition-colors duration-700',
        own ? 'flex-row-reverse self-end' : 'flex-row self-start',
        highlighted && 'bg-(--color-copper-soft)',
      )}
    >
      {!own && (
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-copper-soft text-[10px] font-bold text-(--color-copper-dark)',
            !showMeta && 'invisible',
          )}
          aria-hidden={!showMeta}
        >
          {initials(message.sender_name ?? '?')}
        </span>
      )}
      <div
        className={cn(
          'flex min-w-0 flex-col gap-1',
          own ? 'items-end' : 'items-start',
        )}
      >
        {!own && showMeta && isGroup && (
          <span className="px-1 text-xs font-medium text-(--color-ink-soft)">
            {message.sender_name ?? 'Usuario eliminado'}
          </span>
        )}
        {message.reply_to_message_id != null && (
          <div className="w-full max-w-[280px]">
            <MessageQuotePreview
              target={message.reply_to}
              wasDeleted={!message.reply_to}
              onClick={() => onJumpToMessage(message.reply_to_message_id!)}
            />
          </div>
        )}
        {isFicha ? (
          <MessageCard message={message} onOpen={() => onOpenFicha(message)} />
        ) : (
          <div
            className={cn(
              'rounded-2xl px-3.5 py-2 text-sm break-words',
              own
                ? 'rounded-br-md bg-(--color-copper) text-white'
                : 'rounded-bl-md bg-(--color-surface-2) text-(--color-ink)',
            )}
          >
            {message.body}
          </div>
        )}
        <div className="flex gap-2 px-1">
          <button
            type="button"
            onClick={() => onReply(message)}
            className="text-[10.5px] text-(--color-ink-faint) hover:text-(--color-copper-ink)"
          >
            responder
          </button>
          {!isFicha && (
            <button
              type="button"
              onClick={() => onConvertToTask(message.body ?? '')}
              className="text-[10.5px] text-(--color-ink-faint) hover:text-(--color-copper-ink)"
            >
              convertir en tarea
            </button>
          )}
        </div>
        <span className="px-1 font-mono text-[10.5px] text-(--color-ink-faint)">
          {relativeTime(message.created_at)}
        </span>
      </div>
    </div>
  )
}
