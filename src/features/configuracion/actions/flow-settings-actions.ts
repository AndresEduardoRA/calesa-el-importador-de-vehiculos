'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import type { FlowRule } from '@/features/configuracion/lib/flow-rules'

/**
 * Las reglas de un flujo (docs/flujos-por-origen.md §4.3): encenderlas y
 * apagarlas desde `/configuracion/flujos` → «Ajustes del flujo».
 *
 * Acá no hay ninguna regla: `set_flow_rule` pide la clave de configurar ESE flujo
 * (`42501`), rechaza una regla que el flujo no soporta (`22023`) y apagar una de
 * marca con fases marcadas (`23514`, con sus nombres), y levanta `PT409` si la
 * fila cambió desde que se leyó. Su mensaje llega tal cual a la pantalla.
 *
 * Revalida el layout entero porque una regla cambia lo que muestran la cadena,
 * Medición, el dashboard y el explicador, repartidos entre grupos de ruta.
 */
export interface FlowSettingsActionResult {
  ok?: boolean
  error?: string
  /** El error es el conflicto de edición concurrente (PT409): ofrecer «Recargar». */
  conflict?: boolean
}

export async function setFlowRule(
  flow: FlowKind,
  rule: FlowRule,
  enabled: boolean,
  expectedUpdatedAt?: string | null,
): Promise<FlowSettingsActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_flow_rule', {
    p_flow: flow,
    p_rule: rule,
    p_enabled: enabled,
    ...(expectedUpdatedAt ? { p_expected_updated_at: expectedUpdatedAt } : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
  return { ok: true }
}
