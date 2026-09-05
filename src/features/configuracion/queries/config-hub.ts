import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { AppSettings } from '@/types/database'

export type ConfigHubData = {
  settings: AppSettings | null
}

export async function getConfigHubData(): Promise<ConfigHubData> {
  const supabase = await createClient()

  const { data: settings } = await supabase
    .from('app_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle<AppSettings>()

  return {
    settings: settings ?? null,
  }
}
