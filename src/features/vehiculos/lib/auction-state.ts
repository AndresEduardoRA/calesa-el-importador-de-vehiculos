/**
 * ¿El remate de este vehículo ya pasó? `now` se pasa por parámetro para que
 * la función sea pura (y testeable sin timers falsos).
 *
 * Sin fecha devuelve `false` a propósito: "no sabemos cuándo remata" no es lo
 * mismo que "ya remató", y avisar de un vencimiento que no consta sería peor
 * que callarse. Misma regla que el `auctionLive` inline de
 * `vehicle-list/vehicle-card.tsx`, invertida.
 */
export function isAuctionOver(
  auctionEndAt: string | null | undefined,
  now: number,
): boolean {
  if (auctionEndAt == null) {
    return false
  }
  const end = new Date(auctionEndAt).getTime()
  if (Number.isNaN(end)) {
    return false
  }
  return end <= now
}

// No hay un `isSold()` al lado a propósito, y no es un olvido: **hubo uno** y
// se borró (2026-09-02). Leía `vehicles.sale_status`, una columna que solo se
// llena a mano — apibara no devuelve el desenlace de la subasta, así que en un
// vehículo importado el valor es siempre `'UNKNOWN'` y el predicado era
// permanentemente falso. Un helper así no informa: aparenta una señal que la
// fila no tiene. Qué evidencia haría falta para volver a tener uno honesto:
// ver el bloque de campos sin mapear en `vehicle-auction/parse.ts`. Mientras
// tanto `auction_end_at` (y por lo tanto `isAuctionOver`) es la única señal de
// subasta que un scrape sí provee.
