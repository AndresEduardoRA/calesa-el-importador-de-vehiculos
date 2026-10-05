import 'server-only'

import type { Supabase } from './item-documents'

/**
 * Los datos que cada fase de repuestos pide como **bloqueantes** (`part_state_requirements` con
 * `kind = 'field'` e `is_blocking`), por fase: `{ [stateId]: ['item.carrier', …] }`. Alimenta el
 * aviso junto al campo del drawer (H2, docs/auditoria-coherencia.md): un repuesto no puede dejar
 * vacío lo que su fase actual pide. El rechazo lo decide la base (trigger
 * `trg_part_items_phase_keep_*`); esto sólo deja avisar antes de guardar. Es la configuración del
 * flujo (chica, de lectura abierta a `authenticated`): se lee entera, como los de documento.
 */
export async function getBlockingFieldKeysByState(
  supabase: Supabase,
): Promise<Record<string, string[]>> {
  const { data, error } = await supabase
    .from('part_state_requirements')
    .select('state_id, field_key')
    .eq('kind', 'field')
    .eq('is_blocking', true)
  if (error) {
    throw new Error(
      `No se pudieron leer los datos que piden las fases: ${error.message}`,
    )
  }
  const out: Record<string, string[]> = {}
  for (const r of data ?? []) {
    if (r.field_key == null) {
      continue
    }
    ;(out[r.state_id] ??= []).push(r.field_key)
  }
  return out
}
