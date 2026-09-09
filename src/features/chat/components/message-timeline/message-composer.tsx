'use client'

import { useState, useTransition } from 'react'
import { CalendarPlus, Link2, ListTodo, Lock, Send } from 'lucide-react'
import { sendTextMessage } from '@/features/chat/actions/message-actions'
import { ChatReferenceModal } from './chat-reference-modal'
import { MessageQuotePreview } from './message-quote-preview'
import type { ChatMessageWithRefs } from '@/features/chat/types'

/**
 * `sendTextMessage` nunca tira — siempre `{ok}`/`{error}` (bloqueado,
 * no-miembro, vacío...) — así que para React 19 un `<form action={fn}>`
 * "termina bien" tanto si hubo error como si no, y resetea los campos NO
 * CONTROLADOS al terminar (el bug ya documentado dos veces en
 * `docs/ESTADO.md`, fila `agenda`, arreglado en
 * `agenda/components/agenda-parts/event-form-fields.tsx`). `body` es un
 * único campo de texto libre — el caso simple de ese arreglo: un
 * `value`/`onChange` controlado sobrevive al reset porque React lo vuelve a
 * escribir en cada render, así que alcanza con no vaciarlo en la rama de
 * error (no hace falta el puente de input de texto que sí necesitaron
 * `visibility`/`recipients`, por `checked`, no aplica acá).
 */
export function MessageComposer({
  conversationId,
  onOpenModal,
  replyTo,
  onCancelReply,
  isBlocked = false,
}: {
  conversationId: string
  /** Abre `ChatCreateModal` (dueño del estado en `MessageList`) prellenado con el borrador actual. */
  onOpenModal: (mode: 'event' | 'task', initialTitle: string) => void
  /** Mensaje que este envío va a citar, o `null` si no es una respuesta. Dueño del estado: `MessageList`. */
  replyTo: ChatMessageWithRefs | null
  onCancelReply: () => void
  /**
   * `getCurrentProfile().is_blocked` del usuario en sesión (dato ya
   * resuelto por el gate de autenticación, ver `MessageList`) — puramente
   * para que el compositor se vea bloqueado de entrada, en vez de que el
   * único indicio sea el error que `sendTextMessage` igual devolvería tras
   * enviar (ese chequeo del servidor no se toca ni se duplica acá).
   */
  isBlocked?: boolean
}) {
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [referenceOpen, setReferenceOpen] = useState(false)

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const res = await sendTextMessage(conversationId, formData)
      if (res.error) {
        setError(res.error)
        return
      }
      setError(null)
      setBody('')
      onCancelReply()
    })
  }

  if (isBlocked) {
    return (
      <div className="mx-4 mb-4 flex flex-none items-center gap-2.5 rounded-2xl border border-(--color-rust-ink)/40 bg-(--color-rust-soft) px-3.5 py-3 text-sm text-(--color-rust-ink)">
        <Lock size={15} className="shrink-0" />
        Tu cuenta está bloqueada. Contactá a un administrador para volver a
        escribir acá.
      </div>
    )
  }

  return (
    <form
      action={onSubmit}
      className="mx-4 mb-4 flex-none rounded-2xl border border-(--color-line) bg-(--color-paper-soft) p-3"
    >
      {error && <p className="mb-2 text-xs text-(--color-rust-ink)">{error}</p>}
      {replyTo && (
        <div className="mb-2">
          <MessageQuotePreview
            target={replyTo}
            wasDeleted={false}
            dismissible
            onDismiss={onCancelReply}
          />
          <input type="hidden" name="replyToMessageId" value={replyTo.id} />
        </div>
      )}
      <div className="mb-2 flex gap-1.5">
        <button
          type="button"
          onClick={() => onOpenModal('event', body)}
          className="flex items-center gap-1.5 rounded-lg bg-copper-soft px-2.5 py-1 text-xs font-medium text-copper-ink"
        >
          <CalendarPlus size={13} />
          Evento
        </button>
        <button
          type="button"
          onClick={() => onOpenModal('task', body)}
          className="flex items-center gap-1.5 rounded-lg bg-pine-soft px-2.5 py-1 text-xs font-medium text-pine-ink"
        >
          <ListTodo size={13} />
          Tarea
        </button>
        <button
          type="button"
          onClick={() => setReferenceOpen(true)}
          className="flex items-center gap-1.5 rounded-lg bg-(--color-surface-2) px-2.5 py-1 text-xs font-medium text-(--color-ink-soft)"
        >
          <Link2 size={13} />
          Referenciar
        </button>
      </div>
      <div className="flex items-end gap-2">
        <textarea
          name="body"
          rows={1}
          placeholder="Escribí un mensaje…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="textarea max-h-32 min-h-10 flex-1 resize-none py-2"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <button
          type="submit"
          disabled={pending || body.trim() === ''}
          aria-label="Enviar mensaje"
          className="btn btn-primary h-10 w-10 shrink-0 justify-center rounded-full px-0"
        >
          <Send size={16} />
        </button>
      </div>
      {referenceOpen && (
        <ChatReferenceModal
          conversationId={conversationId}
          onClose={() => setReferenceOpen(false)}
        />
      )}
    </form>
  )
}
