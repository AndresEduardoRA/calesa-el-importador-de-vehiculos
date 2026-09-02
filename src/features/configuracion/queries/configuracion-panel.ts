import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { AppSettings, HelpLink } from '@/types/database'

export type ConfiguracionPanelData = {
  settings: AppSettings | null
  helpLinks: HelpLink[]
}

export async function getConfiguracionPanelData(): Promise<ConfiguracionPanelData> {
  const supabase = await createClient()

  const [{ data: settings }, { data: helpLinks }] = await Promise.all([
    supabase
      .from('app_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle<AppSettings>(),
    supabase
      .from('help_links')
      .select('*')
      .is('owner_id', null)
      .order('sort_order')
      .returns<HelpLink[]>(),
  ])

  return {
    settings: settings ?? null,
    helpLinks: helpLinks ?? [],
  }
}
