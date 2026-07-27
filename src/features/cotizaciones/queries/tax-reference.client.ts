import { createClient } from '@/lib/supabase/client'
import type { TaxVehicleType, TaxIceBracket } from '@/types/database'

/**
 * Tablas de referencia de impuestos (tipos de vehículo + tramos ICE).
 *
 * `includeInactive` sólo lo usan admin/owner, que editan estas tablas desde el
 * modal de referencia y necesitan ver también las filas desactivadas.
 */
export async function fetchTaxReference(includeInactive = false): Promise<{
  vehicleTypes: TaxVehicleType[]
  iceBrackets: TaxIceBracket[]
}> {
  const supabase = createClient()
  const vtQuery = supabase.from('tax_vehicle_types').select('*')
  const ibQuery = supabase.from('tax_ice_brackets').select('*')
  const [vt, ib] = await Promise.all([
    (includeInactive ? vtQuery : vtQuery.eq('is_active', true))
      .order('sort_order')
      .returns<TaxVehicleType[]>(),
    (includeInactive ? ibQuery : ibQuery.eq('is_active', true))
      .order('sort_order')
      .returns<TaxIceBracket[]>(),
  ])
  return { vehicleTypes: vt.data ?? [], iceBrackets: ib.data ?? [] }
}
