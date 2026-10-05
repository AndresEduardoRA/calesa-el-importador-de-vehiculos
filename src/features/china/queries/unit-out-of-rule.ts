import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { EntityOutOfRule } from '@/lib/phase-out-of-rule'

/**
 * Lo que le falta a la unidad para cumplir su fase ACTUAL (H3, docs/auditoria-coherencia.md), o `null`
 * si la cumple. Lo calcula la base (`china_unit_out_of_rule`) con el mismo evaluador que
 * `change_china_unit_state`, y sólo lo devuelve con `china.unit.read` (la de la unidad, su transporte y
 * sus documentos): sin ella, `null`.
 *
 * **Un error lanza**, no cae a `null`: «no hay aviso» porque la lectura falló se leería como «cumple».
 */
export async function getUnitOutOfRule(
  unitId: string,
): Promise<EntityOutOfRule | null> {
  const supabase = await createClient()
  const rows = await readWithRetry('china_unit_out_of_rule', () =>
    supabase.rpc('china_unit_out_of_rule', { p_unit_ids: [unitId] }),
  )
  const row = rows?.[0]
  if (!row) {
    return null
  }
  const { data: state } = await supabase
    .from('china_unit_states')
    .select('name')
    .eq('id', row.state_id)
    .maybeSingle()
  return {
    phaseName: state?.name ?? 'esta fase',
    fields: row.missing_fields,
    docs: row.missing_docs,
  }
}
