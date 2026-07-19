import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type {
  AppSettings,
  HelpLink,
  VehicleState,
  VehicleStateTransition,
  TaxVehicleType,
  TaxIceBracket,
  TransportRoute,
  TransportRate,
} from '@/types/database'

export type ConfiguracionPanelData = {
  settings: AppSettings | null
  vStates: VehicleState[]
  vTrans: VehicleStateTransition[]
  taxVehicleTypes: TaxVehicleType[]
  taxIceBrackets: TaxIceBracket[]
  transportRoutes: (TransportRoute & { rates: TransportRate[] })[]
  helpLinks: HelpLink[]
}

export async function getConfiguracionPanelData(): Promise<ConfiguracionPanelData> {
  const supabase = await createClient()

  const [
    { data: settings },
    { data: vStates },
    { data: vTrans },
    { data: taxVehicleTypes },
    { data: taxIceBrackets },
    { data: transportRoutesRaw },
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
      .from('tax_vehicle_types')
      .select('*')
      .order('sort_order')
      .returns<TaxVehicleType[]>(),
    supabase
      .from('tax_ice_brackets')
      .select('*')
      .order('sort_order')
      .returns<TaxIceBracket[]>(),
    supabase
      .from('transport_routes')
      .select('*, rates:transport_rates(*)')
      .order('sort_order')
      .order('sort_order', { referencedTable: 'transport_rates' })
      .returns<(TransportRoute & { rates: TransportRate[] })[]>(),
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
    taxVehicleTypes: taxVehicleTypes ?? [],
    taxIceBrackets: taxIceBrackets ?? [],
    transportRoutes: transportRoutesRaw ?? [],
    helpLinks: helpLinks ?? [],
  }
}
