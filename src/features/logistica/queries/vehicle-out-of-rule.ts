import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import { expiredDocHint, type EntityOutOfRule } from '@/lib/phase-out-of-rule'

/** Lo que le falta a un vehículo USA, con lo que la ficha sabe decir de cada documento que venció. */
export interface VehicleOutOfRule extends EntityOutOfRule {
  /**
   * Etiqueta de `docs` → «venció el 12/11, subí uno nuevo y aprobalo en Documentos», para los que
   * faltan PORQUE su aprobado venció (`vehicle_out_of_rule_expired_docs`). Los demás no están: el aviso
   * dice lo de siempre.
   */
  docDetails: Readonly<Record<string, string>>
}

/**
 * Lo que le falta al vehículo para cumplir su fase ACTUAL (H3, docs/auditoria-coherencia.md), o `null`
 * si la cumple. Lo calcula la base (`vehicle_out_of_rule`) con el mismo evaluador que
 * `change_vehicle_state` —no una copia en TypeScript, como la que alimenta «Falta A y B para entrar a
 * X» con lo que la pantalla ya leyó— y sólo lo devuelve si quien mira puede ver el vehículo en la
 * logística (`can_access_vehicle_logistics`): sin acceso, `null`, igual que si estuviera en regla.
 *
 * Si le faltan documentos, pregunta además cuáles faltan porque vencieron
 * (`vehicle_out_of_rule_expired_docs`, 20261008170000, el mismo gate) y los cruza por etiqueta: la base
 * no cambia la etiqueta (sigue sin decir «(vencido)»), la ficha cambia el «falta» por «venció el…».
 *
 * **Un error lanza**, no cae a `null`: «no hay aviso» porque la lectura falló se leería como «cumple».
 */
export async function getVehicleOutOfRule(
  vehicleId: string,
): Promise<VehicleOutOfRule | null> {
  const supabase = await createClient()
  const rows = await readWithRetry('vehicle_out_of_rule', () =>
    supabase.rpc('vehicle_out_of_rule', { p_vehicle_ids: [vehicleId] }),
  )
  const row = rows?.[0]
  if (!row) {
    return null
  }
  const [{ data: state }, expired] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('name')
      .eq('id', row.state_id)
      .maybeSingle(),
    row.missing_docs.length > 0
      ? readWithRetry('vehicle_out_of_rule_expired_docs', () =>
          supabase.rpc('vehicle_out_of_rule_expired_docs', {
            p_vehicle_id: vehicleId,
          }),
        )
      : null,
  ])
  const docDetails: Record<string, string> = {}
  for (const e of expired ?? []) {
    if (row.missing_docs.includes(e.missing_doc)) {
      docDetails[e.missing_doc] = expiredDocHint(e.expired_on)
    }
  }
  return {
    phaseName: state?.name ?? 'esta fase',
    fields: row.missing_fields,
    docs: row.missing_docs,
    docDetails,
  }
}
