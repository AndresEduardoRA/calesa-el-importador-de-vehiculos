import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import {
  resolveFlowRules,
  type FlowRules,
} from '@/features/configuracion/lib/flow-rules'

export interface FlowSettingsData {
  /** Las reglas VIGENTES: soportadas y encendidas (sin fila, las de hoy). */
  rules: FlowRules
  /**
   * `flow_settings.updated_at`, para el bloqueo optimista de `set_flow_rule`.
   * `null` = el flujo todavía no tiene fila: nadie cambió nada.
   */
  updatedAt: string | null
  /**
   * La regla «Para el cliente, el vehículo llegó al entrar a: [fase]» (H19,
   * `client_arrival_state_id`). `null` = vacía: el portal nunca dice «Llegó». Sólo USA la usa.
   */
  clientArrivalStateId: string | null
}

/**
 * Las reglas de un flujo, para la pantalla de `/configuracion/flujos`. La lectura
 * es abierta a `authenticated` (la configuración no es secreta, como las fases) y
 * la escritura sólo pasa por `set_flow_rule`.
 */
export async function getFlowSettings(
  flow: FlowKind,
): Promise<FlowSettingsData> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('flow_settings')
    .select(
      'logistics, stale_alert, public_showcase, client_portal, client_arrival_state_id, updated_at',
    )
    .eq('flow_key', flow)
    .maybeSingle()

  return {
    rules: resolveFlowRules(flow, data),
    updatedAt: data?.updated_at ?? null,
    clientArrivalStateId: data?.client_arrival_state_id ?? null,
  }
}
