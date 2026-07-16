import { createClient } from '@/lib/supabase/client'
import type { TransportRoute, TransportRate } from '@/types/database'

export type RouteWithRates = TransportRoute & { rates: TransportRate[] }

/** Clave de ruta de transporte según el origen/destino de la cotización. */
export type TransportRouteKey = 'china' | 'usa_chile' | 'usa_bolivia'

/** Ruta de transporte activa con sus tarifas (ordenadas por sort_order). */
export async function fetchTransportRoute(
  key: TransportRouteKey,
): Promise<RouteWithRates | null> {
  const supabase = createClient()
  const { data } = await supabase
    .from('transport_routes')
    .select('*, rates:transport_rates(*)')
    .eq('key', key)
    .eq('is_active', true)
    .order('sort_order', { referencedTable: 'transport_rates' })
    .maybeSingle<RouteWithRates>()
  return data
}
