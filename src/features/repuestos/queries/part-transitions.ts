import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { PartTransition } from '../types'

/**
 * Lo que el grafo del flujo de repuestos (`part_state_transitions`) deja hacer **desde** las fases
 * dadas: las transiciones cuyo origen es alguna de `fromStateIds`. Alimenta «Marcar llegó» de
 * `/repuestos/contenedores` (docs/auditoria-coherencia.md, §1.b): el selector «Pasan a la fase»
 * ofrece sólo los destinos a los que alguien del contenedor puede ir, y no todas las fases activas.
 *
 * Está **acotada a las fases en las que están los repuestos de la página** (una lista de uuids de
 * fases, chica por definición) y no trae el grafo entero. Es configuración del flujo, de lectura
 * abierta a `authenticated`. Un fallo no es «sin transiciones»: se registra, se reintenta una vez
 * y, si sigue, lanza.
 *
 * El filtro es sólo el del grafo: los roles y los requisitos de cada fase los sigue decidiendo
 * `change_part_items_state`, repuesto por repuesto, y devuelve el motivo de cada rechazo.
 */
export async function getPartTransitionsFrom(
  fromStateIds: readonly string[],
): Promise<PartTransition[]> {
  const ids = [...new Set(fromStateIds)]
  if (ids.length === 0) {
    return []
  }
  const supabase = await createClient()
  const data = await readWithRetry('part_state_transitions', () =>
    supabase
      .from('part_state_transitions')
      .select('from_state_id, to_state_id')
      .in('from_state_id', ids),
  )
  return (data ?? []).map((t) => ({
    fromStateId: t.from_state_id,
    toStateId: t.to_state_id,
  }))
}
