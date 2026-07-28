import { createClient } from '@/lib/supabase/client'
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
