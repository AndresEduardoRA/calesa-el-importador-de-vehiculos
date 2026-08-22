import 'server-only'
import { createClient } from '@/lib/supabase/server'

/**
 * IDs de los leads que el usuario actual marcó como favoritos.
 *
 * No filtra por `user_id`: la policy «lead_favorites: leer propias» ya acota a
 * `auth.uid()`, igual que en `getUserFavoriteQuoteIds`. Un fallo se registra y
 * devuelve vacío para que el filtro falle CERRADO — el llamador lo convierte en
 * el centinela que no matchea nada, mismo criterio que `getLeadIdsByTags`.
 */
export async function getMyFavoriteLeadIds(): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('lead_favorites')
    .select('lead_id')
  if (error) {
    console.error(
      '[leads] filtro de favoritos: fallo leyendo lead_favorites',
      error,
    )
  }
  return [...new Set((data ?? []).map((r) => r.lead_id))]
}

/** Si el usuario actual marcó este lead como favorito. */
export async function isLeadFavorite(leadId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('lead_favorites')
    .select('lead_id')
    .eq('lead_id', leadId)
    .maybeSingle()
  return data != null
}
