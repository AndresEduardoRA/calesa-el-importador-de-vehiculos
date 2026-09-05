/**
 * Compartida entre `getChatMessages` (`server-only`) y
 * `getChatMessagesClient` (`chat-realtime.client.ts`, para el widget
 * flotante) — a diferencia de `BLOCKED_MESSAGE`, acá no hay una frontera
 * TS/SQL que fuerce una copia separada, así que no hay razón para aceptar
 * el riesgo de que diverjan.
 */
export const DEFAULT_MESSAGE_LIMIT = 30
