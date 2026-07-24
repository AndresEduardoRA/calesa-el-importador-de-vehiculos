import { createClient } from '@/lib/supabase/client'
import type {
  QuotePickerVehicle,
  QuoteVehicleOrder,
} from '@/features/cotizaciones/types'
import type { VehicleState } from '@/types/database'

export const QUOTE_VEHICLES_PAGE_SIZE = 12

/** Fila cruda del RPC: los campos del vehículo + el total de la consulta. */
type QuoteVehicleRow = QuotePickerVehicle & { total_count: number }

export interface QuoteVehiclesResult {
  rows: QuotePickerVehicle[]
  total: number
}

/**
 * Página de vehículos "en subasta" para el selector del cotizador (tab
 * Vehículos, columna derecha).
 *
 * Toda la lógica vive en el RPC `search_quote_vehicles`:
 *   · "En subasta = ambos": subasta abierta (`auction_end_at > now()`) **o**
 *     próxima (`sale_status in FUTURE/PRE_BID`). El `now()` es el del servidor,
 *     no el reloj del cliente.
 *   · Búsqueda sin acentos (`f_unaccent`) sobre nombre y lote.
 *   · Orden por proximidad de cierre (`auction_sort_at` asc) o por última
 *     cotización (`last_quoted_at` desc), con desempate estable por `id`.
 *   · Paginación server-side y `total_count` en la misma consulta.
 *
 * RLS: el RPC es SECURITY INVOKER sobre la vista `quote_picker_vehicles`
 * (también `security_invoker`), así que respeta los permisos del usuario.
 */
export async function fetchQuoteVehicles({
  q,
  orden,
  page,
}: {
  q?: string | undefined
  orden: QuoteVehicleOrder
  page: number
}): Promise<QuoteVehiclesResult> {
  const supabase = await createClient()

  // El RPC ya normaliza y acota, pero saneamos la entrada igual: `page` puede
  // venir de la URL y un 0 o un NaN produciría un offset negativo.
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const trimmed = q?.trim()

  const { data, error } = await supabase
    .rpc('search_quote_vehicles', {
      // `p_q?: string` en los tipos generados (arg SQL con `default null`):
      // omitir en vez de pasar `null` para que aplique el default del RPC y
      // respete exactOptionalPropertyTypes.
      ...(trimmed && trimmed.length > 0 ? { p_q: trimmed } : {}),
      p_orden: orden === 'cierre' ? 'cierre' : 'cotizado',
      p_page: safePage,
      p_page_size: QUOTE_VEHICLES_PAGE_SIZE,
    })
    .returns<QuoteVehicleRow[]>()

  if (error) {
    // Sin esto, un fallo de RLS o de tipos se ve igual que "no hay resultados".
    throw new Error(`No se pudieron cargar los vehículos: ${error.message}`)
  }

  const rows = data ?? []

  return {
    // `total_count` es igual en todas las filas (window function); si la página
    // viene vacía, el total es 0.
    total: rows[0]?.total_count ?? 0,
    rows: rows.map(({ total_count: _total, ...vehicle }) => vehicle),
  }
}

/** Estados de vehículo (id/name/color) para el chip de estado de las cards. */
export async function fetchVehicleStates(): Promise<
  Pick<VehicleState, 'id' | 'name' | 'color'>[]
> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('vehicle_states')
    .select('id, name, color')
    .order('sort_order')
    .returns<Pick<VehicleState, 'id' | 'name' | 'color'>[]>()

  if (error) {
    throw new Error(`No se pudieron cargar los estados: ${error.message}`)
  }

  return data ?? []
}
