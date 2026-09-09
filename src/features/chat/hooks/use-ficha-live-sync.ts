'use client'

import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { useChatContext } from '../components/chat-provider'
import { fetchChatMessagesByIds } from '../queries/chat-realtime.client'
import type { ChatMessageWithRefs } from '../types'

/** Ventana para juntar varias señales seguidas en una sola consulta. */
const COALESCE_MS = 60

/**
 * Mantiene al día las fichas de evento/tarea que ya están en pantalla, en
 * una lista de mensajes cualquiera (`MessageList` y `ConversationAgendaList`
 * son los dos consumidores). No abre ningún canal propio: se cuelga del
 * único de la sesión (`useChatContext().onMessage`), así que un hilo con 30
 * fichas sigue teniendo exactamente una suscripción.
 *
 * **La suscripción es señal, no dato.** Un `UPDATE` de `chat_messages`
 * significa "esta fila cambió" — y desde `20260908140000` también "cambió el
 * evento/tarea que esta fila muestra", porque un trigger marca el mensaje
 * que ancla la ficha. El payload de `postgres_changes` NO se renderiza: solo
 * trae columnas de `chat_messages` (`event_id`, `task_id`), nunca el
 * `status`/`title` del evento o la tarea. Lo que se muestra sale de
 * `fetchChatMessagesByIds`, que corre bajo la RLS de quien mira.
 *
 * Se ignora cualquier id que no esté ya en la lista: la consulta queda
 * acotada a lo que hay en pantalla, y una ficha de otra conversación (o de
 * un tramo no cargado) no dispara tráfico.
 *
 * Devuelve `resync()` para re-consultar todo lo visible a demanda — lo usa
 * el panel de detalle cuando el canal vuelve de una caída, ya que
 * `postgres_changes` no reenvía lo perdido.
 *
 * **Lo que no cubre, y no puede**: el borrado suave. Walrus decide a quién
 * entregar re-consultando la fila por PK bajo la RLS del suscriptor, y toda
 * policy de este repo exige `deleted_at IS NULL`, así que un soft delete no
 * se despacha a nadie. Borrar un EVENTO sí llega (su ficha sigue viva y el
 * trigger la marca; el evento deja de resolver y `MessageCard` degrada al
 * estado "sin acceso"); borrar una TAREA no, porque `delete_task` borra en
 * suave también el mensaje de la ficha. Ver el encabezado de
 * `20260908140000` y DECISIONES.md.
 */
export function useFichaLiveSync(
  conversationId: string,
  messages: ChatMessageWithRefs[],
  setMessages: Dispatch<SetStateAction<ChatMessageWithRefs[]>>,
): () => void {
  const { onMessage } = useChatContext()

  // Ids en pantalla, en un ref: el listener se registra una sola vez y
  // necesita la lista más reciente sin re-suscribirse en cada mensaje.
  const visibleIdsRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    visibleIdsRef.current = new Set(messages.map((m) => m.id))
  }, [messages])

  const pendingRef = useRef<Set<string>>(new Set())
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = useCallback(() => {
    timerRef.current = null
    const ids = [...pendingRef.current]
    pendingRef.current = new Set()
    if (ids.length === 0) {
      return
    }
    void fetchChatMessagesByIds(ids).then((fresh) => {
      if (fresh.length === 0) {
        return
      }
      const byId = new Map(fresh.map((m) => [m.id, m]))
      // Reemplaza en su lugar, sin reordenar ni quitar: un id que no volvió
      // (mensaje borrado en suave entre la señal y la consulta) conserva la
      // copia anterior — quitarlo acá sería cambiar el comportamiento del
      // borrado de mensajes, que no pasa por este camino.
      setMessages((prev) => prev.map((m) => byId.get(m.id) ?? m))
    })
  }, [setMessages])

  const queue = useCallback(
    (ids: string[]) => {
      ids.forEach((id) => pendingRef.current.add(id))
      if (timerRef.current == null) {
        timerRef.current = setTimeout(flush, COALESCE_MS)
      }
    },
    [flush],
  )

  useEffect(() => {
    return onMessage((message, type) => {
      if (type !== 'UPDATE' || message.conversation_id !== conversationId) {
        return
      }
      if (!visibleIdsRef.current.has(message.id)) {
        return
      }
      queue([message.id])
    })
  }, [onMessage, conversationId, queue])

  useEffect(() => {
    return () => {
      if (timerRef.current != null) {
        clearTimeout(timerRef.current)
      }
    }
  }, [])

  return useCallback(() => {
    queue([...visibleIdsRef.current])
  }, [queue])
}
