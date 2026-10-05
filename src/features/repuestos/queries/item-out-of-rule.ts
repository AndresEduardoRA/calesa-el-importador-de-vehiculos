import 'server-only'

import type { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { EntityOutOfRule } from '@/lib/phase-out-of-rule'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * Lo que le falta a cada repuesto de `itemIds` (los de UN proyecto: una lista acotada, no una página
 * sin cota) para cumplir su fase ACTUAL (H3, docs/auditoria-coherencia.md). Sólo salen los que están
 * fuera de regla: un repuesto que cumple no tiene entrada. Lo calcula la base (`part_item_out_of_rule`)
 * con el mismo evaluador que `change_part_item_state` —sin los datos `project.*` ni los repuestos en
 * stock, que no se evalúan— y sólo con `parts.project.read`.
 *
 * **Un error lanza**, no cae a «nadie»: «no hay aviso» porque la lectura falló se leería como «cumple».
 */
export async function getItemsOutOfRule(
  supabase: SupabaseServerClient,
  itemIds: readonly string[],
): Promise<Record<string, EntityOutOfRule>> {
  if (itemIds.length === 0) {
    return {}
  }
  const rows = await readWithRetry('part_item_out_of_rule', () =>
    supabase.rpc('part_item_out_of_rule', { p_item_ids: [...itemIds] }),
  )
  const found = rows ?? []
  if (found.length === 0) {
    return {}
  }
  const { data: states } = await supabase
    .from('part_states')
    .select('id, name')
    .in('id', [...new Set(found.map((r) => r.state_id))])
  const names = new Map((states ?? []).map((s) => [s.id, s.name]))
  return Object.fromEntries(
    found.map((r) => [
      r.item_id,
      {
        phaseName: names.get(r.state_id) ?? 'esta fase',
        fields: r.missing_fields,
        docs: r.missing_docs,
      } satisfies EntityOutOfRule,
    ]),
  )
}
