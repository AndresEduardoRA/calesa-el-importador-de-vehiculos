'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { parseAsString, useQueryState } from 'nuqs'
import type { ChatMessage, FollowUpStatus } from '@/types/database'
import { markConversationRead } from '../actions/conversation-actions'
import {
  getChatUnreadTotalClient,
  subscribeToChatMessages,
  type ChatMessageChangeType,
} from '../queries/chat-realtime.client'

/** Ficha de evento/tarea que cambió de estado desde algún `ChatFichaDrawer`. */
export interface ChatFichaStatusChange {
  kind: 'event' | 'task'
  id: string
  status: FollowUpStatus
}

export interface ChatRealtimeState {
  unreadTotal: number
  /** Conversación que el usuario tiene abierta ahora mismo (`/chat?c=`), o `null`. */
  openConversationId: string | null
  /**
   * Conversación que el widget flotante tiene mostrada en este momento, o
   * `null`. Independiente de `openConversationId` (esa es específica de la
   * ruta `/chat`) — el widget vive en el chrome del dashboard y puede tener
   * una conversación a la vista en cualquier otra ruta.
   */
  widgetConversationId: string | null
  setWidgetConversationId: (conversationId: string | null) => void
  markRead: (conversationId: string) => Promise<void>
  /**
   * Suscribirse a cada `chat_messages` INSERT/UPDATE que llega por
   * realtime (fila cruda, sin `sender_name`/`event`/`task` resueltos — ver
   * `chat-realtime.client.ts`). Devuelve la función para desuscribirse.
   * Callback, no un valor reactivo (`lastEvent`): así el componente que
   * escucha llama `setState` desde el propio callback, no desde el cuerpo
   * síncrono de un efecto que "vigila" un valor cambiante — el patrón que
   * ya usa `notifications.client.ts`.
   *
   * El segundo argumento distingue INSERT de UPDATE porque son dos señales
   * distintas: INSERT = "hay mensajes nuevos después de tu cursor"; UPDATE =
   * "esta fila que ya tenés cambió" (una edición, o el estado de la ficha de
   * evento/tarea que ancla — ver `useFichaLiveSync`).
   */
  onMessage: (
    listener: (message: ChatMessage, type: ChatMessageChangeType) => void,
  ) => () => void
  /**
   * Se dispara cuando el canal vuelve a conectarse tras una caída.
   * `postgres_changes` no reenvía lo que pasó mientras el socket estuvo
   * abajo, así que quien tenga estado local (el hilo, el panel de detalle)
   * lo re-consulta acá en vez de quedarse viejo hasta un refresh manual.
   */
  onReconnect: (listener: () => void) => () => void
  /**
   * Pub-sub chico, mismo patrón que `onMessage`: `ChatFichaDrawer` emite un
   * cambio de estado (marcar hecho/reabrir/cancelar) y quien lo necesite
   * (el hilo donde se tocó, y el panel de detalle de la conversación si
   * está montado) lo escucha para parchear su propia copia local — sin
   * pasar por el servidor de nuevo. Sigue siendo local a ESTA pestaña: lo
   * que sincroniza a las demás sesiones es `useFichaLiveSync` (la señal de
   * realtime sobre el `chat_messages` que ancla la ficha, `20260908140000`).
   * Los dos conviven a propósito: este parche es instantáneo y sin
   * round-trip para quien tocó el botón; la señal llega un instante después
   * con el mismo valor, y aplicarla de nuevo es idempotente.
   */
  onFichaStatusChange: (
    listener: (change: ChatFichaStatusChange) => void,
  ) => () => void
  emitFichaStatusChange: (change: ChatFichaStatusChange) => void
}

/**
 * Un solo canal de chat por sesión, montado en `ChatProvider`
 * (`(dashboard)/layout.tsx`) — mismo motivo que `useNotificationsBell`: que
 * el badge del sidebar y la pantalla de `/chat` compartan un único fetch y
 * un único canal, siempre sincronizados.
 *
 * `openConversationId` es el punto donde `?c=` se reconcilia con nuqs: la
 * página de `/chat` sigue leyendo `searchParams.c` para su fetch inicial
 * (nuqs no corre en un Server Component), esto es la lectura del lado del
 * cliente, para saber qué conversación está "abierta" a efectos de
 * realtime/marcar-leído.
 */
export function useChatRealtime(
  userId: string,
  initialUnread: number,
): ChatRealtimeState {
  const pathname = usePathname()
  const [c] = useQueryState('c', parseAsString)
  const openConversationId = pathname === '/chat' ? c : null
  const [widgetConversationId, setWidgetConversationId] = useState<
    string | null
  >(null)
  // La conversación "bajo la mirada" a efectos de marcar-leído automático al
  // llegar un mensaje: la de `/chat?c=` si estamos ahí, si no la que el
  // widget flotante tenga mostrada en cualquier otra ruta. Antes de que
  // existiera el widget esto era solo `openConversationId` — generalizarlo
  // acá evita que el widget necesite su propio mecanismo de marcar-leído en
  // paralelo al de esta suscripción.
  const activeConversationId = openConversationId ?? widgetConversationId

  // El canal se suscribe una sola vez por sesión (como notifications-bell);
  // su callback necesita siempre la conversación activa más reciente sin
  // forzar una resuscripción por cada navegación entre conversaciones — de
  // ahí el ref (escrito en un efecto, nunca durante el render) en vez de
  // una dependencia del efecto de abajo.
  const activeConversationRef = useRef(activeConversationId)
  useEffect(() => {
    activeConversationRef.current = activeConversationId
  }, [activeConversationId])

  const [unreadTotal, setUnreadTotal] = useState(initialUnread)
  const listenersRef = useRef(
    new Set<(message: ChatMessage, type: ChatMessageChangeType) => void>(),
  )
  const reconnectListenersRef = useRef(new Set<() => void>())

  // Recalcula, no suma/resta a mano: un contador que se incrementa o
  // decrementa en el cliente es una clase de bug clásica de este patrón
  // (drift entre pestañas, condiciones de carrera). El RPC es barato
  // (`chat_unread_total()`, ver `chat-conversations.ts`), así que refrescar
  // en cada evento relevante es más simple y no puede desincronizarse.
  const refreshUnread = useCallback(() => {
    getChatUnreadTotalClient().then(setUnreadTotal)
  }, [])

  const markRead = useCallback(
    async (conversationId: string) => {
      const res = await markConversationRead(conversationId)
      if (res.error) {
        return
      }
      refreshUnread()
    },
    [refreshUnread],
  )

  const onMessage = useCallback(
    (listener: (message: ChatMessage, type: ChatMessageChangeType) => void) => {
      listenersRef.current.add(listener)
      return () => {
        listenersRef.current.delete(listener)
      }
    },
    [],
  )

  const onReconnect = useCallback((listener: () => void) => {
    reconnectListenersRef.current.add(listener)
    return () => {
      reconnectListenersRef.current.delete(listener)
    }
  }, [])

  const fichaListenersRef = useRef(
    new Set<(change: ChatFichaStatusChange) => void>(),
  )

  const onFichaStatusChange = useCallback(
    (listener: (change: ChatFichaStatusChange) => void) => {
      fichaListenersRef.current.add(listener)
      return () => {
        fichaListenersRef.current.delete(listener)
      }
    },
    [],
  )

  const emitFichaStatusChange = useCallback((change: ChatFichaStatusChange) => {
    fichaListenersRef.current.forEach((listener) => listener(change))
  }, [])

  useEffect(() => {
    const unsubscribe = subscribeToChatMessages(
      (message, type) => {
        listenersRef.current.forEach((listener) => listener(message, type))
        if (message.sender_id === userId) {
          return
        }
        // `markRead` solo tiene sentido en un INSERT: un UPDATE no crea un
        // no-leído. Lo que SÍ puede mover el contador es un borrado suave
        // (deja de contar como pendiente), y por eso se recalcula igual —
        // `chat_unread_total()` es una fila, ver `refreshUnread`.
        if (
          type === 'INSERT' &&
          message.conversation_id === activeConversationRef.current
        ) {
          void markRead(message.conversation_id)
          return
        }
        refreshUnread()
      },
      () => {
        refreshUnread()
        reconnectListenersRef.current.forEach((listener) => listener())
      },
    )
    return unsubscribe
  }, [userId, markRead, refreshUnread])

  return {
    unreadTotal,
    openConversationId,
    widgetConversationId,
    setWidgetConversationId,
    markRead,
    onMessage,
    onReconnect,
    onFichaStatusChange,
    emitFichaStatusChange,
  }
}
