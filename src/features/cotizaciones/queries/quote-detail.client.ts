import { createClient } from '@/lib/supabase/client'
import { QUOTE_DETAIL_SELECT } from '@/features/cotizaciones/queries/quote-select'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'

/**
 * Lecturas on-demand para abrir el detalle (drawer/maestro-detalle) desde el
 * cotizador: el selector solo tiene datos parciales, así que al abrir el detalle
 * se trae la fila completa. RLS: bajo la sesión del usuario en el browser.
 *
 * Las equivalentes de lead viven en su feature dueña:
 * `@/features/leads/queries/lead-detail.client`.
 */

/** Vehículo completo por id (para reutilizar VehicleQuickDrawerBody). */
export async function fetchVehicleFull(id: string): Promise<Vehicle | null> {
  const supabase = createClient()
  const { data } = await supabase
    .from('vehicles')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle<Vehicle>()
  return data ?? null
}

/**
 * Cotización completa por id (para reutilizar `QuoteQuickDrawerFooter` desde
 * vistas que solo traen un resumen, ej. `HistorialTab` o `CotizacionesTab` de
 * vehículos).
 */
export async function fetchQuoteDetailById(
  id: string,
): Promise<QuoteDetail | null> {
  const supabase = createClient()
  const { data } = await supabase
    .from('quotes')
    .select(QUOTE_DETAIL_SELECT)
    .eq('id', id)
    .maybeSingle()
  return (data as unknown as QuoteDetail) ?? null
}

/**
 * La otra versión de una pareja dealer 20/40 (docs/dealer-pareja.md §6.3), para las superficies que abren una
 * cotización por id (la ficha del chat). A lo sumo una: el índice único `(dealer_pair_id, dealer_container)` deja dos
 * filas por pareja, así que la respuesta está acotada por diseño.
 */
export async function fetchQuotePairSibling(
  pairId: string,
  excludeId: string,
): Promise<QuoteDetail | null> {
  const supabase = createClient()
  const { data } = await supabase
    .from('quotes')
    .select(QUOTE_DETAIL_SELECT)
    .eq('dealer_pair_id', pairId)
    .neq('id', excludeId)
    .maybeSingle()
  return (data as unknown as QuoteDetail) ?? null
}

/**
 * Modo de cambio por defecto de USA, para alimentar `VehicleQuickDrawer` desde
 * contextos que no lo tienen a mano (hoy: `chat`, que no hereda ningún listado
 * paginado de vehículos). `fetchVehicleFull` sólo trae de `public.vehicles`
 * (inventario USA — China/Oficina viven en otras tablas), así que el único
 * default que puede aplicar acá es el de ese origen. Versión cliente de
 * `defaultExchangeModeForSource('usa', …)` (`configuracion/lib/quote-settings`,
 * que es `server-only` por el resto del módulo que la rodea).
 */
export async function fetchDefaultExchangeModeUsa(): Promise<ExchangeMode> {
  const supabase = createClient()
  const { data } = await supabase
    .from('app_settings')
    .select('quote_exchange_mode_usa')
    .eq('id', 1)
    .maybeSingle()
  return (data?.quote_exchange_mode_usa ?? 'both') as ExchangeMode
}

/** Si el usuario actual marcó esta cotización como favorita. */
export async function fetchQuoteFavoriteStatus(id: string): Promise<boolean> {
  const supabase = createClient()
  const { data } = await supabase
    .from('quote_favorites')
    .select('quote_id')
    .eq('quote_id', id)
    .maybeSingle()
  return data != null
}
