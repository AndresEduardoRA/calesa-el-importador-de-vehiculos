import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import {
  resolveStalePolicy,
  type StalePolicy,
} from '@/features/configuracion/lib/stale-policy'

/**
 * La política de demora vigente de un flujo: si la alerta está encendida y el
 * valor por defecto de `app_settings`. Es lo único que un lector del umbral
 * necesita para calcular `effectiveStaleThreshold` (docs/DECISIONES.md,
 * 2026-10-03, F1): lo usan el dashboard del admin, el panel de logística y La
 * cadena. El explicador de flujo, que corre en el navegador, usa su gemela
 * `stale-policy.client.ts`.
 */
export async function getStalePolicy(
  flow: FlowKind = 'usa',
): Promise<StalePolicy> {
  const supabase = await createClient()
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
  return resolveStalePolicy({
    flow,
    stored: settings.data,
    appDefaultDays: app.data?.logistics_stale_days_default,
  })
}
