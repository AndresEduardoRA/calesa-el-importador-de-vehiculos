import { createClient } from '@/lib/supabase/client'

/**
 * Fila mínima para saber "¿ya fue cotizado?" y listar el historial dentro del
 * modal Vehículo / botón-publicación del wizard USA — no el desglose de
 * `vehicle-quote-history.client.ts` (esa alimenta la tab Historial del drawer
 * de una cotización ya guardada, con búsqueda y paginación server-side).
 */
export interface VehicleQuoteLinkHistoryItem {
  id: string
  created_at: string
  status: string
  kind: string
  creator: { full_name: string | null } | null
}

const SELECT = [
  'id, created_at, status, kind',
  'creator:profiles!quotes_created_by_fkey(full_name)',
].join(', ')

/**
 * Todas las cotizaciones (preventa o final, de cualquier asesor) de un
 * vehículo vinculado, visibles por RLS del usuario actual — "cotizado" no
 * mira `created_by`. Generalizada por columna de vínculo como
 * `getDeliveredQuoteForVehicleLink` (`actions.ts`): hoy sólo se conecta en
 * USA (`vehicle_id`), Oficina (`office_vehicle_id`) queda lista para cuando
 * se decida sumarla ahí.
 *
 * No excluye ninguna cotización por id — el wizard filtra la que está
 * editando con `excludeQuote` (`usa/utils/vehicle-quote-status.ts`), para que
 * esa regla viva en un solo lugar puro y testeado.
 */
export async function fetchVehicleQuoteLinkHistory({
  id,
  column,
}: {
  id: string
  column: 'vehicle_id' | 'office_vehicle_id'
}): Promise<VehicleQuoteLinkHistoryItem[]> {
  const clean = id.trim()
  if (!clean) {
    return []
  }
  const supabase = createClient()
  const { data, error } = await supabase
    .from('quotes')
    .select(SELECT)
    .eq(column, clean)
    .order('created_at', { ascending: false })
    .returns<VehicleQuoteLinkHistoryItem[]>()

  if (error) {
    throw new Error(`No se pudo cargar el historial: ${error.message}`)
  }
  return data ?? []
}
