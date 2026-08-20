import { createClient } from '@/lib/supabase/client'
import type { OfficeVehicleEditable } from '@/features/catalogo/types'

/**
 * Ficha COMPLETA (con `note` y `min_price_usd`) para abrir el editor.
 *
 * Se pide on-demand al pulsar Editar en vez de bajar las fichas completas de
 * toda la página: el listado no las necesita y así los campos internos no
 * viajan al cliente salvo cuando alguien va a editarlos.
 *
 * ⚠️ Esto es ocultamiento en la APP, no un límite de seguridad: la política
 * `"office_vehicles: leer autenticado"` es `USING (true)`, así que cualquier
 * usuario autenticado puede leer estas columnas llamando a PostgREST
 * directamente. Es el mismo modelo que ya rige `vehicles` y `catalog_vehicles`
 * en este repo (usuario interno autenticado = confiable; `is_blocked` es la
 * barrera real). Si algún día hay que cerrarlo de verdad, el lugar es la RLS
 * —una vista sin esas columnas para quien no sea admin/owner—, no esta query.
 */
export async function fetchOfficeVehicleForEdit(
  id: string,
): Promise<OfficeVehicleEditable | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('office_vehicles')
    .select('*')
    .eq('id', id)
    .maybeSingle<OfficeVehicleEditable>()

  if (error) {
    throw new Error(`No se pudo cargar el vehículo: ${error.message}`)
  }
  return data ?? null
}
