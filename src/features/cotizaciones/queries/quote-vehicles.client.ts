import { createClient } from '@/lib/supabase/client'
import { normalizeSearch } from '@/lib/utils'
import type {
  QuotePickerVehicle,
  QuoteVehicleOrder,
} from '@/features/cotizaciones/types'
import type { VehicleState } from '@/types/database'

export const QUOTE_VEHICLES_PAGE_SIZE = 12

const SELECT = [
  'id, name, lot, image_url',
  'buy_now_price, estimated_retail_value',
  'current_state_id, sale_status',
  'auction_end_at, auction_end_utc, yard_time_zone',
  'auction_sort_at, last_quoted_at',
].join(', ')

export interface QuoteVehiclesResult {
  rows: QuotePickerVehicle[]
  total: number
}

/**
 * Página de vehículos "en subasta" para el selector del cotizador (tab
 * Vehículos, columna derecha). Server-side: filtra, ordena y pagina sobre la
 * vista `quote_picker_vehicles`.
 *
 * "En subasta = ambos": subasta abierta (`auction_end_at` en el futuro) **o**
 * próxima (`sale_status in FUTURE/PRE_BID`). Orden por proximidad de cierre
 * (`auction_sort_at` asc) o por fecha de última cotización (`last_quoted_at`
 * desc). RLS: la vista es `security_invoker`, respeta los permisos del usuario.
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
  const supabase = createClient()
  const from = (page - 1) * QUOTE_VEHICLES_PAGE_SIZE
  const to = from + QUOTE_VEHICLES_PAGE_SIZE - 1
  const nowIso = new Date().toISOString()

  let query = supabase
    .from('quote_picker_vehicles')
    .select(SELECT, { count: 'exact' })
    .is('deleted_at', null)
    .or(`auction_end_at.gt.${nowIso},sale_status.in.(FUTURE,PRE_BID)`)

  const trimmed = q?.trim()
  if (trimmed) {
    const nq = normalizeSearch(trimmed)
    query = query.or(`name.ilike.%${nq}%,lot.ilike.%${nq}%`)
  }

  query =
    orden === 'cierre'
      ? query.order('auction_sort_at', { ascending: true, nullsFirst: false })
      : query.order('last_quoted_at', { ascending: false, nullsFirst: false })

  const { data, count } = await query.range(from, to)
  const rows = (data as unknown as QuotePickerVehicle[]) ?? []
  return { rows, total: count ?? 0 }
}

/** Estados de vehículo (id/name/color) para el chip de estado de las cards. */
export async function fetchVehicleStates(): Promise<
  Pick<VehicleState, 'id' | 'name' | 'color'>[]
> {
  const supabase = createClient()
  const { data } = await supabase
    .from('vehicle_states')
    .select('id, name, color')
    .order('sort_order')
    .returns<Pick<VehicleState, 'id' | 'name' | 'color'>[]>()
  return data ?? []
}
