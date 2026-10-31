import { createClient } from '@/lib/supabase/client'
import type { TransportRoute, TransportRate } from '@/types/database'

export type RouteWithRates = TransportRoute & { rates: TransportRate[] }

/** Clave de ruta de transporte según el origen/destino de la cotización. */
export type TransportRouteKey = 'china' | 'usa_chile' | 'usa_bolivia' | 'dealer'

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

/**
 * Lo mismo que `fetchTransportRoute`, pero sin confundir «la lectura falló»
 * con «la ruta no existe»: el modal de dealer muestra un «Reintentar» para lo
 * primero y «Crear ruta» (admin/owner) o «Sin tarifas cargadas» para lo
 * segundo. `fetchTransportRoute` sigue igual para USA y China.
 *
 * Cota: una ruta y sus tarifas son un catálogo acotado por diseño (decenas de
 * filas: los destinos de dealer los carga a mano admin/owner), muy por debajo
 * del corte de 1000 filas de PostgREST; `key` es UNIQUE, así que `maybeSingle`
 * nunca ve dos candidatos (`.claude/rules/escala.md` §2, excepción).
 */
export async function loadTransportRoute(
  key: TransportRouteKey,
): Promise<{ route: RouteWithRates | null; failed: boolean }> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('transport_routes')
    .select('*, rates:transport_rates(*)')
    .eq('key', key)
    .eq('is_active', true)
    .order('sort_order', { referencedTable: 'transport_rates' })
    .maybeSingle<RouteWithRates>()
  if (error) {
    return { route: null, failed: true }
  }
  return { route: data, failed: false }
}
