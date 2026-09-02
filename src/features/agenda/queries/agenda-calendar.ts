import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { EventRow, Profile } from '@/types/database'

export interface AgendaCalendarData {
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  events: EventRow[]
}

/**
 * Eventos en `[startsAtISO, endsAtExclusiveISO)` (instantes UTC ya resueltos
 * por el caller a partir del rango de la grilla visible). Sin filtro de
 * `status`: el estado se comunica visualmente en la grilla (color + tachado),
 * no recortando filas — a diferencia de `agenda-list.ts`. RLS (`events:
 * leer`) ya acota por usuario/visibilidad; no se agrega ningún filtro de
 * asesor porque no existe ninguno hoy en la UI de agenda.
 *
 * `advisors` duplica la consulta de `agenda-list.ts` (~6 líneas) a
 * propósito: ese archivo queda intocado, y `NewEventForm` sigue
 * necesitando la lista para su checklist de destinatarios.
 */
export async function getAgendaCalendarData(
  startsAtISO: string,
  endsAtExclusiveISO: string,
): Promise<AgendaCalendarData> {
  const supabase = await createClient()

  const [advisorsResult, eventsResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('role', 'advisor')
      .eq('is_active', true)
      .eq('is_blocked', false)
      .order('full_name')
      .returns<Pick<Profile, 'id' | 'full_name'>[]>(),
    supabase
      .from('events')
      .select('*')
      .is('deleted_at', null)
      .gte('starts_at', startsAtISO)
      .lt('starts_at', endsAtExclusiveISO)
      .order('starts_at', { ascending: true })
      .returns<EventRow[]>(),
  ])

  return {
    advisors: advisorsResult.data ?? [],
    events: eventsResult.data ?? [],
  }
}
