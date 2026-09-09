'use client'

import { useEffect, useRef, useState } from 'react'
import { useChatContext } from '../chat-provider'
import {
  fetchChatMessagesAround,
  fetchChatMessagesSince,
  getChatMessagesClient,
} from '@/features/chat/queries/chat-realtime.client'
import { applyFichaStatusChange } from '@/features/chat/lib/apply-ficha-status-change'
import { useFichaLiveSync } from '@/features/chat/hooks/use-ficha-live-sync'
import {
  formatMessageDayLabel,
  isNewMessageDay,
} from '@/features/chat/lib/message-day-label'
import { MessageBubble } from './message-bubble'
import { MessageComposer } from './message-composer'
import { ChatCreateModal } from './chat-create-modal'
import { ChatFichaDrawer } from './chat-ficha-drawer'
import type {
  ChatConversationListItem,
  ChatConversationMemberOption,
  ChatMessageWithRefs,
} from '@/features/chat/types'
import type { UserRole } from '@/types/database'

/** Recorta y aplana el body de un mensaje para precargar el título del modal de "convertir en tarea" — un body largo no tiene tope en la base y `MessageCard` no trunca el título, así que quedaría como título permanente e ilegible si no se acota acá. */
function toTitlePrefill(body: string): string {
  return body.replace(/\s+/g, ' ').trim().slice(0, 120)
}

/**
 * Cuerpo reactivo de la conversación: mensajes + composer. Reemplaza el
 * `.map` que antes vivía en `message-timeline.tsx` — ese archivo sigue
 * siendo servidor (header, estado vacío), esto es lo que necesita realtime.
 *
 * `onMessage` (contexto de `ChatProvider`) entrega la fila cruda de
 * `chat_messages` — sin `sender_name`/`event`/`task` resueltos. En vez de
 * insertarla tal cual, se usa como señal de "hay algo nuevo" para pedir
 * `fetchChatMessagesSince` (hidratada, acotada a lo que falta) — cubre por
 * igual un mensaje ajeno y el propio (el `INSERT` de `sendTextMessage`
 * también vuelve por acá).
 *
 * Los `UPDATE` no pasan por acá: los toma `useFichaLiveSync`, que re-consulta
 * SOLO los mensajes ya en pantalla que cambiaron. `fetchChatMessagesSince`
 * no serviría para eso — avanza por cursor de `created_at`, y una ficha que
 * cambia de estado no mueve su `created_at`.
 */
export function MessageList({
  conversation,
  initialMessages,
  members,
  currentProfileId,
  currentProfileRole,
  currentProfileIsBlocked = false,
}: {
  conversation: ChatConversationListItem
  initialMessages: ChatMessageWithRefs[]
  members: ChatConversationMemberOption[]
  currentProfileId: string
  /** Para el gate de permisos de `ChatFichaDrawer` (`canManageEvent`/`isEventInPersonalAgenda`). */
  currentProfileRole: UserRole
  /** Ver `MessageComposer` — deshabilita el compositor con un aviso, en vez de dejar que el único feedback sea el error tras enviar. */
  currentProfileIsBlocked?: boolean
}) {
  const { onMessage, onReconnect, markRead, emitFichaStatusChange } =
    useChatContext()
  const [messages, setMessages] = useState(initialMessages)
  const [modalState, setModalState] = useState<{
    mode: 'event' | 'task'
    initialTitle: string
  } | null>(null)
  const [openFichaId, setOpenFichaId] = useState<string | null>(null)
  const openFicha = messages.find((m) => m.id === openFichaId) ?? null
  const isGroup = conversation.kind === 'group'
  const conversationId = conversation.id
  const scrollRef = useRef<HTMLDivElement>(null)
  const latestCreatedAtRef = useRef(
    messages.at(-1)?.created_at ?? conversation.created_at,
  )
  const [replyTo, setReplyTo] = useState<ChatMessageWithRefs | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  /** `true` mientras `messages` muestra una ventana histórica (llegó por un salto a una cita vieja), no la cola en vivo. Ver `jumpToMessage`. */
  const [viewingHistoricalWindow, setViewingHistoricalWindow] = useState(false)
  const [jumpError, setJumpError] = useState<string | null>(null)

  function scrollAndHighlight(id: string) {
    document
      .getElementById(`chat-message-${id}`)
      ?.scrollIntoView({ block: 'center' })
    setHighlightId(id)
    setTimeout(() => setHighlightId((cur) => (cur === id ? null : cur)), 1600)
  }

  function jumpToMessage(id: string) {
    setJumpError(null)
    if (document.getElementById(`chat-message-${id}`)) {
      scrollAndHighlight(id)
      return
    }
    fetchChatMessagesAround(conversationId, id).then((around) => {
      if (around.length === 0) {
        setJumpError('Ese mensaje ya no está disponible.')
        return
      }
      setMessages(around)
      setViewingHistoricalWindow(true)
      requestAnimationFrame(() => scrollAndHighlight(id))
    })
  }

  /**
   * `deleteMessage` no se propaga por realtime (borrado suave — ver README):
   * quien borra se lo saca de encima acá, en su propia sesión. Además de
   * quitar la fila, limpia cualquier cita ya hidratada que apuntara a ella
   * (`reply_to`, no `reply_to_message_id`) para que esa burbuja pase a
   * mostrar "Mensaje eliminado" (`MessageQuotePreview#wasDeleted`) en vez de
   * quedarse con el contenido viejo — mismo texto que ya usa una cita cuyo
   * mensaje no hidrató desde el vamos.
   */
  function handleMessageDeleted(id: string) {
    setMessages((prev) =>
      prev
        .filter((m) => m.id !== id)
        .map((m) => {
          if (m.reply_to?.id !== id) {
            return m
          }
          const { reply_to: _replyTo, ...rest } = m
          return rest
        }),
    )
  }

  function returnToRecent() {
    getChatMessagesClient(conversationId).then((recent) => {
      setMessages(recent)
      setViewingHistoricalWindow(false)
      latestCreatedAtRef.current =
        recent.at(-1)?.created_at ?? conversation.created_at
    })
  }

  useEffect(() => {
    if (conversation.unread_count > 0) {
      void markRead(conversationId)
    }
    // Deliberadamente `[]`: marca leído una vez al abrir esta conversación.
    // Un cambio de conversación remonta este componente entero (navegación
    // de página completa), no hace falta repetir el efecto por eso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const resyncVisibleFichas = useFichaLiveSync(
    conversationId,
    messages,
    setMessages,
  )

  useEffect(() => {
    return onMessage((message, type) => {
      // Solo INSERT: el `UPDATE` (edición, o la señal de ficha de
      // `20260908140000`) lo maneja `useFichaLiveSync`.
      if (type !== 'INSERT' || message.conversation_id !== conversationId) {
        return
      }
      // Mientras se muestra una ventana histórica (se llegó por un salto a
      // una cita vieja), NO appendear acá: el hueco entre esa ventana y un
      // mensaje nuevo pegado al final sería confuso. El botón de "volver a
      // los mensajes recientes" es el único camino de vuelta en ese caso —
      // ver README de chat, límite conocido.
      if (viewingHistoricalWindow) {
        return
      }
      fetchChatMessagesSince(conversationId, latestCreatedAtRef.current).then(
        (fresh) => {
          if (fresh.length === 0) {
            return
          }
          setMessages((prev) => {
            const known = new Set(prev.map((m) => m.id))
            const toAdd = fresh.filter((m) => !known.has(m.id))
            return toAdd.length > 0 ? [...prev, ...toAdd] : prev
          })
          latestCreatedAtRef.current = fresh[fresh.length - 1]!.created_at
          if (message.sender_id !== currentProfileId) {
            void markRead(conversationId)
          }
        },
      )
    })
  }, [
    onMessage,
    conversationId,
    currentProfileId,
    markRead,
    viewingHistoricalWindow,
  ])

  // Reconexión: `postgres_changes` no reenvía lo que pasó con el socket
  // caído, así que se vuelve a pedir la cola en vivo entera — eso recupera
  // de una vez los mensajes perdidos Y el estado actual de cada ficha.
  // Mientras se mira una ventana histórica no se la pisa: ahí alcanza con
  // re-consultar las fichas visibles.
  useEffect(() => {
    return onReconnect(() => {
      if (viewingHistoricalWindow) {
        resyncVisibleFichas()
        return
      }
      void getChatMessagesClient(conversationId).then((recent) => {
        setMessages(recent)
        latestCreatedAtRef.current =
          recent.at(-1)?.created_at ?? conversation.created_at
      })
    })
  }, [
    onReconnect,
    conversationId,
    conversation.created_at,
    viewingHistoricalWindow,
    resyncVisibleFichas,
  ])

  useEffect(() => {
    // No pisar el scroll de `jumpToMessage` cuando se acaba de reemplazar
    // `messages` por una ventana histórica -- ahí el destino lo decide el
    // salto (`scrollAndHighlight`), no "ir al final".
    if (viewingHistoricalWindow) {
      return
    }
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages.length, viewingHistoricalWindow])

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4"
        >
          {messages.length === 0 ? (
            <p className="m-auto text-sm text-(--color-ink-faint)">
              Todavía no hay mensajes en esta conversación.
            </p>
          ) : (
            messages.map((message, index) => {
              const previous = messages[index - 1]
              const own = message.sender_id === currentProfileId
              const showMeta =
                !own &&
                (previous == null || previous.sender_id !== message.sender_id)
              const showDayDivider = isNewMessageDay(
                previous?.created_at,
                message.created_at,
              )
              return (
                <div key={message.id} className="flex flex-col">
                  {showDayDivider && (
                    <div className="flex items-center gap-3 py-2.5 first:pt-0">
                      <span
                        className="h-px flex-1 bg-(--color-line)"
                        aria-hidden
                      />
                      <span className="shrink-0 text-[10.5px] font-medium tracking-wider text-(--color-ink-faint) uppercase">
                        {formatMessageDayLabel(message.created_at)}
                      </span>
                      <span
                        className="h-px flex-1 bg-(--color-line)"
                        aria-hidden
                      />
                    </div>
                  )}
                  <MessageBubble
                    message={message}
                    own={own}
                    showMeta={showMeta}
                    isGroup={isGroup}
                    canModerate={
                      currentProfileRole === 'admin' ||
                      currentProfileRole === 'owner'
                    }
                    isBlocked={currentProfileIsBlocked}
                    highlighted={message.id === highlightId}
                    onConvertToTask={(body) =>
                      setModalState({
                        mode: 'task',
                        initialTitle: toTitlePrefill(body),
                      })
                    }
                    onOpenFicha={(m) => setOpenFichaId(m.id)}
                    onReply={setReplyTo}
                    onJumpToMessage={jumpToMessage}
                    onDeleted={handleMessageDeleted}
                  />
                </div>
              )
            })
          )}
        </div>
        {viewingHistoricalWindow && (
          <button
            type="button"
            onClick={returnToRecent}
            className="btn btn-primary absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 text-xs shadow-lg"
          >
            ↓ Volver a los mensajes recientes
          </button>
        )}
        {jumpError && (
          <p className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-lg bg-(--color-surface) px-3 py-1.5 text-xs text-(--color-rust-ink) shadow-lg">
            {jumpError}
          </p>
        )}
      </div>
      <MessageComposer
        conversationId={conversationId}
        onOpenModal={(mode, initialTitle) =>
          setModalState({ mode, initialTitle })
        }
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        isBlocked={currentProfileIsBlocked}
      />
      {modalState && (
        <ChatCreateModal
          mode={modalState.mode}
          conversationId={conversationId}
          conversationName={conversation.display_name}
          isEveryone={conversation.is_everyone}
          members={members}
          initialTitle={modalState.initialTitle}
          onClose={() => setModalState(null)}
        />
      )}
      <ChatFichaDrawer
        message={openFicha}
        currentProfile={{ id: currentProfileId, role: currentProfileRole }}
        onClose={() => setOpenFichaId(null)}
        onChanged={(change) => {
          setMessages((prev) => applyFichaStatusChange(prev, change))
          emitFichaStatusChange(change)
        }}
      />
    </>
  )
}
