import 'server-only'
import { createClient } from '@/lib/supabase/server'

/**
 * `web_advisor_queue.is_available` del asesor logueado. Todo asesor tiene fila
 * desde que `web_advisor_queue_sync()` la crea al ponerle `role = 'advisor'` a
 * su perfil — si por algún motivo no la tuviera, se asume disponible (mismo
 * default de la columna) en vez de mostrarlo como apagado sin que haya
 * apagado nada él mismo.
 */
export async function getMyAvailability(advisorId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('web_advisor_queue')
    .select('is_available')
    .eq('advisor_id', advisorId)
    .maybeSingle()
  return data?.is_available ?? true
}
