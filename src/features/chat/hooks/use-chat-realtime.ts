'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { parseAsString, useQueryState } from 'nuqs'
import type { ChatMessage } from '@/types/database'
import { markConversationRead } from '../actions/conversation-actions'
import {
  getChatUnreadTotalClient,
  subscribeToChatMessages,
} from '../queries/chat-realtime.client'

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
   */
  onMessage: (listener: (message: ChatMessage) => void) => () => void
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
  const listenersRef = useRef(new Set<(message: ChatMessage) => void>())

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

  const onMessage = useCallback((listener: (message: ChatMessage) => void) => {
    listenersRef.current.add(listener)
    return () => {
      listenersRef.current.delete(listener)
    }
  }, [])

  useEffect(() => {
    const unsubscribe = subscribeToChatMessages((message) => {
      listenersRef.current.forEach((listener) => listener(message))
      if (message.sender_id === userId) {
        return
      }
      if (message.conversation_id === activeConversationRef.current) {
        void markRead(message.conversation_id)
        return
      }
      refreshUnread()
    })
    return unsubscribe
  }, [userId, markRead, refreshUnread])

  return {
    unreadTotal,
    openConversationId,
    widgetConversationId,
    setWidgetConversationId,
    markRead,
    onMessage,
  }
}
