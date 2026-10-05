'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import {
  denyUnlessCanConfigChinaStates,
  denyUnlessCanConfigPartStates,
  denyUnlessCanConfigStates,
} from '@/features/configuracion/queries/state-config-permissions'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import type { FlowSettingsActionResult } from './flow-settings-actions'

/**
 * La marca de fase «Se puede asignar contenedor» (H9, `allows_container_assignment`):
 * se enciende y se apaga desde el inspector de `/configuracion/flujos`, en los tres flujos.
 *
 * **Es una RPC propia (`set_phase_container_window`) y no una clave más del patch de
 * `update_vehicle_state` / `update_china_unit_state` / `update_part_state`**: esas tres fijan su
 * cuerpo con tests de «sólo inserciones» que esta marca no tiene por qué reabrir, y su
 * `UpdateStatePatch` no se toca.
 *
 * Acá no hay ninguna regla: la RPC pide la clave de configurar ESE flujo (`42501`), levanta
 * `PT409` si la fase cambió desde que se leyó (`expectedUpdatedAt`), no escribe ni audita si no
 * hay cambio real y, con cambio, deja una fila `state_updated` con la marca vieja y la nueva. El
 * candado de afuera es el mismo de las demás acciones de fase de cada flujo: falla rápido y en
 * castellano en vez de viajar a la base para volver con un 42501. Qué hace cumplir la marca (los
 * triggers de `vehicle_transport`, `china_unit_transport` y `part_items`) vive en la base.
 *
 * Revalida el layout entero, como las demás: la marca la leen la ficha del vehículo, la de la
 * unidad China, el drawer del repuesto y el embarque, repartidos entre grupos de ruta.
 */
const DENY_UNLESS_CAN_CONFIG: Record<FlowKind, () => Promise<string | null>> = {
  usa: denyUnlessCanConfigStates,
  china: denyUnlessCanConfigChinaStates,
  parts: denyUnlessCanConfigPartStates,
}

export async function setPhaseContainerWindow(
  flow: FlowKind,
  stateId: string,
  allows: boolean,
  expectedUpdatedAt?: string | null,
): Promise<FlowSettingsActionResult> {
  const denied = await DENY_UNLESS_CAN_CONFIG[flow]()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_phase_container_window', {
    p_flow: flow,
    p_state_id: stateId,
    p_allows: allows,
    ...(expectedUpdatedAt ? { p_expected_updated_at: expectedUpdatedAt } : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
  return { ok: true }
}
