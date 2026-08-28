import { createClient } from '@/lib/supabase/client'
import type { LeadOriginRow } from '@/types/database'

/**
 * Todas las filas del catálogo (activas + archivadas). La RLS ya permite
 * lectura a cualquier autenticado, así que un solo fetch de cliente alcanza
 * para los Pills del formulario (que filtran localmente) y para el panel de
 * administración — evita prop-threading a través de las ~9 páginas/componentes
 * que renderizan el formulario de lead.
 */
export async function fetchLeadOrigins(): Promise<LeadOriginRow[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('lead_origins')
    .select('*')
    .order('sort_order')
    .order('created_at')
  return data ?? []
}
