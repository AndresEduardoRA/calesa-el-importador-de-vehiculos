import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { HelpLink } from '@/types/database'

/**
 * Links de ayuda del topbar. La RLS ya mezcla globales + personales del
 * usuario, y help_link_hidden devuelve solo sus ocultamientos. Tablas chicas,
 * se leen enteras en el layout (dinámico).
 */
export async function getHelpLinks(): Promise<{
  links: HelpLink[]
  hiddenIds: string[]
}> {
  const supabase = await createClient()
  const [{ data: links }, { data: hiddenRows }] = await Promise.all([
    supabase
      .from('help_links')
      .select('*')
      .order('sort_order')
      .order('created_at'),
    supabase.from('help_link_hidden').select('link_id'),
  ])

  return {
    links: links ?? [],
    hiddenIds: (hiddenRows ?? []).map((r) => r.link_id),
  }
}
