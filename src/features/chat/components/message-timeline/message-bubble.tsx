'use client'

import { useState, useTransition } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { cn, initials } from '@/lib/utils'
import { relativeTime } from '@/lib/dates'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  deleteMessage,
  editMessage,
} from '@/features/chat/actions/message-actions'
import { MessageCard } from './message-card'
import { MessageQuotePreview } from './message-quote-preview'
import type { ChatMessageWithRefs } from '@/features/chat/types'

/**
 * Editar/eliminar viven acá (no en `message-list.tsx`) porque, a diferencia
 * de "responder"/"convertir en tarea"/"abrir ficha" (que sí necesitan
 * coordinar con el resto del hilo — precargar el composer, abrir un modal
 * compartido, abrir el drawer), son mutaciones que empiezan y terminan en
 * esta burbuja. `editMessage` no necesita avisarle a nadie: el `UPDATE` de
 * `body` vuelve por el canal realtime que ya escucha `useFichaLiveSync` y
 * reemplaza el mensaje en su lugar (ver README de `chat`) — armar un segundo
 * camino acá sería duplicar ese mecanismo. `deleteMessage` sí necesita avisar
 * (`onDeleted`): el borrado suave NO se propaga por realtime (ninguna policy
 * de lectura deja pasar una fila con `deleted_at` seteado, ni siquiera hacia
 * quien la borró), así que sacar el mensaje de la lista en pantalla es
 * responsabilidad de quien la posee (`MessageList`).
 */
export function MessageBubble({
  message,
  own,
  showMeta,
  isGroup,
  canModerate,
  isBlocked,
  onConvertToTask,
  onOpenFicha,
  onReply,
  onJumpToMessage,
  onDeleted,
  highlighted,
}: {
  message: ChatMessageWithRefs
  own: boolean
  /** Primer mensaje de una racha consecutiva del mismo remitente ajeno. */
  showMeta: boolean
  /** En un directo el remitente ajeno ya está en el header de la columna. */
  isGroup: boolean
  /** `currentProfileRole` es admin/owner — mismo rol real que evalúa `get_my_role()` dentro de `delete_chat_message`, así que este gate nunca ofrece un botón que la RPC vaya a rechazar. */
  canModerate: boolean
  /** Ver `MessageComposer#isBlocked` — mismo criterio: no ofrecer un control que el servidor va a rechazar igual. */
  isBlocked: boolean
  /** Abre `ChatCreateModal` en modo tarea, prellenada con este mensaje. */
  onConvertToTask: (body: string) => void
  /** Abre `ChatFichaDrawer` para esta ficha de evento/tarea. */
  onOpenFicha: (message: ChatMessageWithRefs) => void
  /** Precarga este mensaje como cita en el composer. */
  onReply: (message: ChatMessageWithRefs) => void
  /** Salta al mensaje citado por `message.reply_to_message_id` en el hilo. */
  onJumpToMessage: (id: string) => void
  /** Saca el mensaje (y cualquier cita que apunte a él) del estado de `MessageList` tras un borrado exitoso. */
  onDeleted: (id: string) => void
  /** Breve resalte tras saltar acá desde una cita — ver `MessageList#jumpToMessage`. */
  highlighted?: boolean
}) {
  const isFicha = message.kind !== 'text'
  const canEdit = own && !isFicha && !isBlocked
  const canDelete = (own || canModerate) && !isBlocked
  const isEdited =
    !isFicha && new Date(message.updated_at) > new Date(message.created_at)

  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(message.body ?? '')
  const [editError, setEditError] = useState<string | null>(null)
  const [editPending, startEditTransition] = useTransition()
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deletePending, startDeleteTransition] = useTransition()
  const { confirm, dialog } = useConfirm()

  function startEdit() {
    setDraft(message.body ?? '')
    setEditError(null)
    setIsEditing(true)
  }

  function submitEdit() {
    if (draft.trim() === '') {
      return
    }
    startEditTransition(async () => {
      const formData = new FormData()
      formData.set('body', draft)
      const res = await editMessage(message.id, formData)
      if (res.error) {
        setEditError(res.error)
        return
      }
      setEditError(null)
      setIsEditing(false)
    })
  }

  async function handleDelete() {
    const ok = await confirm('Esta acción no se puede deshacer.', {
      title: 'Eliminar mensaje',
      confirmLabel: 'Eliminar',
    })
    if (!ok) {
      return
    }
    startDeleteTransition(async () => {
      const res = await deleteMessage(message.id)
      if (res.error) {
        setDeleteError(res.error)
        return
      }
      onDeleted(message.id)
    })
  }

  return (
    <div
      id={`chat-message-${message.id}`}
      className={cn(
        'flex max-w-[min(420px,85%)] items-end gap-2 rounded-2xl transition-colors duration-700',
        own ? 'flex-row-reverse self-end' : 'flex-row self-start',
        highlighted && 'bg-(--color-copper-soft)',
      )}
    >
      {dialog}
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
        {isEditing ? (
          <div className="w-full min-w-[220px] rounded-2xl bg-(--color-surface-2) p-2">
            <textarea
              autoFocus
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  submitEdit()
                }
                if (e.key === 'Escape') {
                  setIsEditing(false)
                }
              }}
              className="textarea w-full resize-none text-sm"
            />
            {editError && (
              <p className="mt-1 text-xs text-(--color-rust-ink)">
                {editError}
              </p>
            )}
            <div className="mt-1.5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="text-[10.5px] text-(--color-ink-faint) hover:text-(--color-ink)"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={submitEdit}
                disabled={editPending || draft.trim() === ''}
                className="text-[10.5px] font-medium text-(--color-copper-ink) disabled:opacity-50"
              >
                Guardar
              </button>
            </div>
          </div>
        ) : isFicha ? (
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
        {!isEditing && (
          <div className="flex items-center gap-2 px-1">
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
            {canEdit && (
              <button
                type="button"
                onClick={startEdit}
                aria-label="Editar mensaje"
                title="Editar mensaje"
                className="text-(--color-ink-faint) hover:text-(--color-copper-ink)"
              >
                <Pencil size={11} />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deletePending}
                aria-label="Eliminar mensaje"
                title="Eliminar mensaje"
                className="text-(--color-ink-faint) hover:text-(--color-rust-ink) disabled:opacity-50"
              >
                <Trash2 size={11} />
              </button>
            )}
          </div>
        )}
        {deleteError && (
          <p className="px-1 text-[10.5px] text-(--color-rust-ink)">
            {deleteError}
          </p>
        )}
        <span className="px-1 font-mono text-[10.5px] text-(--color-ink-faint)">
          {relativeTime(message.created_at)}
          {isEdited && ' · editado'}
        </span>
      </div>
    </div>
  )
}
