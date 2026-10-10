'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'

/**
 * Switch de disponibilidad en la cola de asesores web (`/perfil`). La policy
 * `web_advisor_queue: asesor cambia su disponibilidad` ya acota el `UPDATE` a
 * `advisor_id = auth.uid()` — acá alcanza con no aceptar otro id por parámetro.
 *
 * Si el `UPDATE` no afecta ninguna fila (el asesor no tiene fila en
 * `web_advisor_queue` — no debería pasar, `web_advisor_queue_sync()` la crea
 * sola, pero no es un caso a esconder) se devuelve error en vez de mentir que
 * se guardó.
 */
export async function updateAvailability(isAvailable: boolean) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data, error } = await supabase
    .from('web_advisor_queue')
    .update({ is_available: isAvailable })
    .eq('advisor_id', user.id)
    .select('advisor_id')

  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No tenés una fila en la cola de asesores web. Pedile a un admin que te dé de alta.',
    }
  }

  revalidatePath('/perfil')
  return { ok: true }
}
