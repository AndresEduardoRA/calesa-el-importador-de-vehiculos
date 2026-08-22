import { createClient } from '@/lib/supabase/client'

/**
 * Si el usuario actual marcó este lead como favorito.
 *
 * Lo usa el botón de la estrella cuando nadie le precarga el estado — el caso
 * del drawer rápido, que se abre desde el listado y desde el tablero de
 * oportunidades. La RLS acota a `auth.uid()`, así que no hay `.eq('user_id')`.
 */
export async function fetchLeadFavoriteStatus(
  leadId: string,
): Promise<boolean> {
  const supabase = createClient()
  const { data } = await supabase
    .from('lead_favorites')
    .select('lead_id')
    .eq('lead_id', leadId)
    .maybeSingle()
  return data != null
}
