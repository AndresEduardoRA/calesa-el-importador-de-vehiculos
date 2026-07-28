import { createClient } from '@/lib/supabase/client'
import type { LeadSafe, LeadTag } from '@/types/database'

/**
 * Lecturas on-demand del lead desde el browser, para abrir `LeadQuickDrawer` /
 * `LeadQuickDrawerBody` desde listados que solo tienen datos parciales (el
 * cotizador y el board de oportunidades). Se cargan al abrir el detalle, no en
 * la carga inicial de la lista. RLS: bajo la sesión del usuario en el browser.
 */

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
