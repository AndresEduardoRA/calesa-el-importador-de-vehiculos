import { createClient } from '@/lib/supabase/client'
import type { TaxVehicleType, TaxIceBracket } from '@/types/database'

/** Tablas de referencia de impuestos activas (tipos de vehículo + tramos ICE). */
export async function fetchTaxReference(): Promise<{
  vehicleTypes: TaxVehicleType[]
  iceBrackets: TaxIceBracket[]
}> {
  const supabase = createClient()
  const [vt, ib] = await Promise.all([
    supabase
      .from('tax_vehicle_types')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .returns<TaxVehicleType[]>(),
    supabase
      .from('tax_ice_brackets')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .returns<TaxIceBracket[]>(),
  ])
  return { vehicleTypes: vt.data ?? [], iceBrackets: ib.data ?? [] }
}
