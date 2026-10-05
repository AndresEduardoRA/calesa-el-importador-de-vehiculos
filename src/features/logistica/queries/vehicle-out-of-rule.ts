import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { EntityOutOfRule } from '@/lib/phase-out-of-rule'

/**
 * Lo que le falta al vehículo para cumplir su fase ACTUAL (H3, docs/auditoria-coherencia.md), o `null`
 * si la cumple. Lo calcula la base (`vehicle_out_of_rule`) con el mismo evaluador que
 * `change_vehicle_state` —no una copia en TypeScript, como la que alimenta «Falta A y B para entrar a
 * X» con lo que la pantalla ya leyó— y sólo lo devuelve si quien mira puede ver el vehículo en la
 * logística (`can_access_vehicle_logistics`): sin acceso, `null`, igual que si estuviera en regla.
 *
 * **Un error lanza**, no cae a `null`: «no hay aviso» porque la lectura falló se leería como «cumple».
 */
export async function getVehicleOutOfRule(
  vehicleId: string,
): Promise<EntityOutOfRule | null> {
  const supabase = await createClient()
  const rows = await readWithRetry('vehicle_out_of_rule', () =>
    supabase.rpc('vehicle_out_of_rule', { p_vehicle_ids: [vehicleId] }),
  )
  const row = rows?.[0]
  if (!row) {
    return null
  }
  const { data: state } = await supabase
    .from('vehicle_states')
    .select('name')
    .eq('id', row.state_id)
    .maybeSingle()
  return {
    phaseName: state?.name ?? 'esta fase',
    fields: row.missing_fields,
    docs: row.missing_docs,
  }
}
