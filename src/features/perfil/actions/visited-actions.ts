'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'

/**
 * Borra el historial de "visto" del usuario autenticado (servidor). No hace
 * falta RPC: la RLS de `visited_items` ya es `FOR ALL USING (user_id =
 * auth.uid())`, así que el `DELETE` sólo puede alcanzar filas propias — mismo
 * patrón que `deleteMyTag` en `tag-actions.ts`. Borrar 0 filas no es error:
 * "no había nada que limpiar" es un resultado exitoso.
 *
 * Sólo borra este lado (BD). El caché de `localStorage` lo borra el cliente
 * con `clearVisited()` de `@/lib/visited-store` — las dos puntas, o el chip
 * repuebla desde la que quedó sin limpiar.
 */
export async function clearMyVisited(): Promise<{
  ok: boolean
  error?: string
}> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { ok: false, error: 'No autenticado' }
  }

  const { error } = await supabase
    .from('visited_items')
    .delete()
    .eq('user_id', user.id)
  if (error) {
    return { ok: false, error: error.message }
  }

  revalidatePath('/perfil')
  return { ok: true }
}
