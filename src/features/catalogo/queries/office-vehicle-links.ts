import 'server-only'

import { createClient } from '@/lib/supabase/server'

/**
 * Los dos cross-links de `office_vehicles` que la ficha muestra en el
 * sidebar (`Reserva`, `Origen del vehículo`) y que hoy nadie resuelve: son
 * lecturas puntuales, acotadas a un solo id (el de la propia ficha), no un
 * listado — por eso no valen una query de `leads`/`vehiculos` más pesada
 * (`getLeadDetail`, `getVehiclesListData`). Si la RLS no devuelve fila (lead
 * fuera de alcance del asesor), `null` — la ficha lo trata como "sin nombre",
 * nunca muestra un uuid pelado.
 */

export async function getReservedLeadName(
  leadId: string,
): Promise<string | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('leads_safe')
    .select('full_name')
    .eq('id', leadId)
    .maybeSingle()
  return data?.full_name ?? null
}

export interface SourceVehicleSummary {
  id: string
  name: string
  lot: string
}

export async function getSourceVehicleSummary(
  vehicleId: string,
): Promise<SourceVehicleSummary | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicles')
    .select('id, name, lot')
    .eq('id', vehicleId)
    .maybeSingle()
  return data ?? null
}
