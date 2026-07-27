import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type {
  AppSettings,
  HelpLink,
  VehicleState,
  VehicleStateTransition,
} from '@/types/database'

export type ConfiguracionPanelData = {
  settings: AppSettings | null
  vStates: VehicleState[]
  vTrans: VehicleStateTransition[]
  helpLinks: HelpLink[]
}

export async function getConfiguracionPanelData(): Promise<ConfiguracionPanelData> {
  const supabase = await createClient()

  const [
    { data: settings },
    { data: vStates },
    { data: vTrans },
    { data: helpLinks },
  ] = await Promise.all([
    supabase
      .from('app_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle<AppSettings>(),
    supabase
      .from('vehicle_states')
      .select('*')
      .order('sort_order')
      .returns<VehicleState[]>(),
    supabase
      .from('vehicle_state_transitions')
      .select('*')
      .returns<VehicleStateTransition[]>(),
    supabase
      .from('help_links')
      .select('*')
      .is('owner_id', null)
      .order('sort_order')
      .returns<HelpLink[]>(),
  ])

  return {
    settings: settings ?? null,
    vStates: vStates ?? [],
    vTrans: vTrans ?? [],
    helpLinks: helpLinks ?? [],
  }
}
