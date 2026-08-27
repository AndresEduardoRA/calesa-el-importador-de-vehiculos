'use server'

import { createClient } from '@/lib/supabase/server'
import type { VisitedKind } from '@/lib/visited-store'

/**
 * Upsert optimista de una marca de "visto". La llama `markVisited` (store de
 * cliente) sin `await` — nunca debe bloquear ni romper la navegación, así
 * que un error se loguea y se traga acá, no se propaga.
 *
 * La identidad la resuelve la RPC vía `auth.uid()`, nunca un id que mande
 * esta función: por eso no recibe `profileId` como parámetro.
 *
 * A propósito no dispara `revalidatePath`/`revalidateTag`: nada
 * server-rendered depende de `visited_items`, y hacerlo convertiría cada
 * click en un refresco de ruta.
 */
export async function upsertVisited(
  kind: VisitedKind,
  entityId: string,
): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('mark_visited', {
    p_kind: kind,
    p_entity_id: entityId,
  })
  if (error) {
    console.error('mark_visited', error)
  }
}
