import { createClient } from '@/lib/supabase/client'
import type { ChinaCommissionRate } from '@/types/database'

/**
 * Tabla de referencia de comisiones China.
 *
 * `includeInactive` sólo lo usan admin/owner, que editan esta tabla desde el
 * modal de comisión y necesitan ver también las filas dadas de baja.
 */
export async function fetchChinaCommissionRates(
  includeInactive = false,
): Promise<ChinaCommissionRate[]> {
  const supabase = createClient()
  const query = supabase.from('china_commission_rates').select('*')
  const { data } = await (includeInactive ? query : query.eq('is_active', true))
    .order('sort_order')
    .returns<ChinaCommissionRate[]>()
  return data ?? []
}
