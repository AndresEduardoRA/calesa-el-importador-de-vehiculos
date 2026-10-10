import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getAppSettingsRow } from '@/lib/app-settings'
import type { Port } from '@/types/database'

export async function getPortsData(): Promise<Port[]> {
  const supabase = await createClient()
  const { data } = await supabase.from('ports').select('*').order('name')
  return data ?? []
}

/** Capa global del país predeterminado (`app_settings.ports_default_country`,
 * escrita por `updatePortsDefaultCountry`). `null` = sin fijar. */
export async function getPortsDefaultCountry(): Promise<string | null> {
  const { data } = await getAppSettingsRow()
  return data?.ports_default_country ?? null
}
