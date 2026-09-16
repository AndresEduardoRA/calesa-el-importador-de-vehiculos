import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Port } from '@/types/database'

export async function getPortsData(): Promise<Port[]> {
  const supabase = await createClient()
  const { data } = await supabase.from('ports').select('*').order('name')
  return data ?? []
}

/** Capa global del país predeterminado (`app_settings.ports_default_country`,
 * escrita por `updatePortsDefaultCountry`). `null` = sin fijar. */
export async function getPortsDefaultCountry(): Promise<string | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('app_settings')
    .select('ports_default_country')
    .eq('id', 1)
    .maybeSingle()
  return data?.ports_default_country ?? null
}
