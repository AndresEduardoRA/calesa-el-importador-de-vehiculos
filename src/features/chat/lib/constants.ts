/**
 * Compartida entre `getChatMessages` (`server-only`) y
 * `getChatMessagesClient` (`chat-realtime.client.ts`, para el widget
 * flotante) — a diferencia de `BLOCKED_MESSAGE`, acá no hay una frontera
 * TS/SQL que fuerce una copia separada, así que no hay razón para aceptar
 * el riesgo de que diverjan.
 */
export const DEFAULT_MESSAGE_LIMIT = 30

/**
 * Tope defensivo de `getChatConversationAgendaItems` — no es paginación (la
 * query ya está acotada a UNA conversación con `.eq('conversation_id', …)`),
 * es un límite de por-las-dudas para que un chat con años de fichas no
 * arrastre una consulta sin fin al panel de detalle.
 */
export const MAX_AGENDA_ITEMS = 200
