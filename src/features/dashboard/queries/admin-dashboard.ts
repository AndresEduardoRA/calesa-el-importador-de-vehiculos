import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { AppSettings } from '@/types/database'

export type AdminDashboardData = {
  settings: AppSettings | null
}

/**
 * Configuración que necesita el inicio de admin: solo el tipo de cambio.
 *
 * Antes traía también `vehicle_states` (para "Inventario por estado") y
 * `ports` (para `PortsMap`). Los dos salieron del inicio de admin cuando la
 * vista pasó a ser cola de trabajo + alertas, y con ellos sus consultas: el
 * inventario por estado sigue vivo en `owner-view` con su propio `states` de
 * `getOwnerDashboardData()`, y `PortsMap` se reubica aparte.
 */
export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const supabase = await createClient()

  const { data } = await supabase
    .from('app_settings')
    .select('quote_official_dollar, quote_blue_dollar, quote_exchange_mode')
    .eq('id', 1)
    .maybeSingle<AppSettings>()

  return { settings: data }
}
