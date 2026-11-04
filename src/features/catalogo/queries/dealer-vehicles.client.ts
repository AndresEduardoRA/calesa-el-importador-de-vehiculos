import { createClient } from '@/lib/supabase/client'
import {
  DEALER_VEHICLES_MAX_PAGE,
  DEALER_VEHICLES_PAGE_SIZE,
} from '@/features/catalogo/lib/dealer-vehicle-limits'
import type { DealerStatus, DealerVehicleRow } from '@/features/catalogo/types'

/**
 * Una página de fichas dealer desde el navegador, por la RPC `search_dealer_vehicles`
 * (la de D1: una sola forma de leer, también la que usará el drawer del cotizador).
 *
 * **Un solo pedido por página**: la portada viaja dentro de la RPC y no hay conteo
 * exacto para mostrar un número. Se pide `limit + 1` para saber si hay otra página
 * (la fila de más no se dibuja). El cursor es el `created_at` **como texto**, tal
 * cual lo devolvió la fila anterior: un `Date` pierde los microsegundos y la página
 * siguiente repetiría o saltaría filas.
 *
 * Un error **se lanza**: la pantalla lo muestra con «Reintentar» y no lo toma por
 * «no hay fichas».
 */
export async function fetchDealerVehiclesPage({
  q,
  status = 'active',
  after,
  limit = DEALER_VEHICLES_PAGE_SIZE,
}: {
  q?: string | undefined
  status?: DealerStatus | undefined
  after?: Pick<DealerVehicleRow, 'created_at' | 'id'> | null | undefined
  /** Cuántas fichas se quieren (sin la de más). */
  limit?: number | undefined
}): Promise<DealerVehicleRow[]> {
  // +1 para saber si hay más; la RPC corta en `DEALER_VEHICLES_MAX_PAGE`.
  const asked = Math.min(Math.max(1, limit) + 1, DEALER_VEHICLES_MAX_PAGE)
  const supabase = createClient()
  const term = q?.trim()
  const { data, error } = await supabase.rpc('search_dealer_vehicles', {
    ...(term ? { p_q: term } : {}),
    p_status: status,
    ...(after
      ? { p_after_created_at: after.created_at, p_after_id: after.id }
      : {}),
    p_limit: asked,
  })
  if (error) {
    throw new Error(error.message)
  }
  return (data ?? []) as DealerVehicleRow[]
}
