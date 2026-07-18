import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { Vehicle } from '@/types/database'

/** Vehículo a editar (todas las columnas). `null` si no existe. */
export async function getVehicleForEdit(id: string): Promise<Vehicle | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicles')
    .select('*')
    .eq('id', id)
    .single()
  return (data as Vehicle | null) ?? null
}
