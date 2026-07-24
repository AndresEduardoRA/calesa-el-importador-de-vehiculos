import { createClient } from '@/lib/supabase/client'
import type { LeadSafe, LeadTag, Vehicle } from '@/types/database'

/**
 * Lecturas on-demand para abrir el detalle (drawer/maestro-detalle) desde el
 * cotizador: el selector solo tiene datos parciales, así que al abrir el detalle
 * se trae la fila completa. RLS: bajo la sesión del usuario en el browser.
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

/** Lead completo por id (para reutilizar LeadQuickDrawerBody). */
export async function fetchLeadFull(id: string): Promise<LeadSafe | null> {
  const supabase = createClient()
  const { data } = await supabase
    .from('leads_safe')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  return (data as LeadSafe | null) ?? null
}

/** Etiquetas de lead (las necesita el Resumen del detalle de lead). */
export async function fetchLeadTags(): Promise<LeadTag[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('lead_tags')
    .select('*')
    .order('name')
    .returns<LeadTag[]>()
  return data ?? []
}
