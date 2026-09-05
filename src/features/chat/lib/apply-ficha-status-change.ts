import type { ChatFichaStatusChange } from '../hooks/use-chat-realtime'
import type { ChatMessageWithRefs } from '../types'

/**
 * Parchea el `.event.status`/`.task.status` de los mensajes que matcheen un
 * cambio emitido por `ChatFichaDrawer` (`emitFichaStatusChange`) — sin
 * volver a pedir nada al servidor. Compartida por `MessageList` (el hilo,
 * donde se tocó el botón) y `ConversationDetailPanel` (la lista "Eventos y
 * tareas de este chat"), los dos consumidores de `ChatMessageWithRefs[]`
 * que necesitan reflejar el mismo cambio.
 */
export function applyFichaStatusChange(
  messages: ChatMessageWithRefs[],
  change: ChatFichaStatusChange,
): ChatMessageWithRefs[] {
  return messages.map((m) => {
    if (change.kind === 'event' && m.event && m.event.id === change.id) {
      return { ...m, event: { ...m.event, status: change.status } }
    }
    if (change.kind === 'task' && m.task && m.task.id === change.id) {
      return { ...m, task: { ...m.task, status: change.status } }
    }
    return m
  })
}
