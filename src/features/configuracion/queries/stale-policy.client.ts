import { createClient } from '@/lib/supabase/client'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import {
  resolveStalePolicy,
  type StalePolicy,
} from '@/features/configuracion/lib/stale-policy'

/**
 * `getStalePolicy` (ver `stale-policy.ts`) para quien corre en el navegador:
 * el explicador de flujo de `/logistica`. `null` si no se pudo leer ninguna de
 * las dos tablas, para que quien muestra el número pueda decir «no se pudo leer»
 * en vez de inventar un umbral.
 */
export async function fetchStalePolicy(
  flow: FlowKind = 'usa',
): Promise<StalePolicy | null> {
  const supabase = createClient()
  const [settings, app] = await Promise.all([
    supabase
      .from('flow_settings')
      .select('stale_alert')
      .eq('flow_key', flow)
      .maybeSingle(),
    supabase
      .from('app_settings')
      .select('logistics_stale_days_default')
      .eq('id', 1)
      .maybeSingle(),
  ])
  if (settings.error && app.error) {
    return null
  }
  return resolveStalePolicy({
    flow,
    stored: settings.data,
    appDefaultDays: app.data?.logistics_stale_days_default,
  })
}
