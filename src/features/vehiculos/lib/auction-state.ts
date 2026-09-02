import type { Database } from '@/types/database'

type SaleStatus = Database['public']['Enums']['sale_status']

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

/**
 * ¿El lote ya se vendió?
 *
 * Ojo con las expectativas: apibara **no** devuelve `sale_status` (ver el
 * comentario de `mapApibaraVehicleToScrapedData` en `vehicle-auction/parse.ts`)
 * y tanto el alta como la edición lo dejan en `'UNKNOWN'` por defecto, así que
 * en la práctica esta rama solo se enciende si alguien lo editó a mano. Se
 * mantiene porque cuesta nada y es la única señal explícita de "vendido" que
 * hay en la fila.
 */
export function isSold(saleStatus: SaleStatus | null | undefined): boolean {
  return saleStatus === 'SOLD'
}
